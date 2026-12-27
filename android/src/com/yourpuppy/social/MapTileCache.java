package com.yourpuppy.social;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;

/** Bounded, private cache of public OSM tiles actually requested by the map viewport.
 * No prefetch, account identifiers, location markers, credentials, or other URLs.
 */
final class MapTileCache {
    static final long MAX_DISK_BYTES=50L*1024L*1024L;
    private static final int MAX_TILE_BYTES=1024*1024;
    private static final long FALLBACK_TTL=7L*24*60*60*1000;
    private static final String UA="Puppy Live Android ("+OriginConfig.ORIGIN+")";
    private static final Pattern TILE=Pattern.compile("^/([0-9]{1,2})/([0-9]{1,5})/([0-9]{1,5})\\.png$");
    private final File directory;
    private static final Object disk=new Object();
    private static final Object[] fetchLocks=new Object[32];
    static {for(int i=0;i<fetchLocks.length;i++)fetchLocks[i]=new Object();}
    MapTileCache(File cacheDir) {
        directory=new File(cacheDir,"osm-viewed-tiles-v1");
        synchronized(disk){File[] temps=directory.listFiles((dir,name)->name.endsWith(".tmp"));if(temps!=null)for(File t:temps)t.delete();}
    }
    private static class Entry{
        final byte[] bytes; final long expiresAt; final String etag,lastModified,cacheControl,expires;
        Entry(byte[] bytes,long expiresAt,String etag,String lastModified,String cacheControl,String expires){this.bytes=bytes;this.expiresAt=expiresAt;this.etag=etag;this.lastModified=lastModified;this.cacheControl=cacheControl;this.expires=expires;}
    }
    static boolean matches(WebResourceRequest r){
        Uri u=r.getUrl();
        if(r.isForMainFrame()||!"GET".equals(r.getMethod())||!"https".equals(u.getScheme())||
           !"tile.openstreetmap.org".equals(u.getHost())||u.getPort()!=-1||u.getQuery()!=null||u.getFragment()!=null||u.getUserInfo()!=null)return false;
        Matcher m=TILE.matcher(u.getEncodedPath()==null?"":u.getEncodedPath());
        if(!m.matches())return false;
        try{
            int z=Integer.parseInt(m.group(1)),x=Integer.parseInt(m.group(2)),y=Integer.parseInt(m.group(3));
            return z>=4&&z<=14&&x<(1<<z)&&y<(1<<z)
              &&("/"+z+"/"+x+"/"+y+".png").equals(u.getEncodedPath());
        }catch(NumberFormatException e){return false;}
    }
    WebResourceResponse serve(WebResourceRequest r){
        if(!matches(r))return null;
        String path=r.getUrl().getEncodedPath();
        File file=new File(directory,digest(path)+".tile");
        synchronized(fetchLocks[(file.getName().hashCode()&Integer.MAX_VALUE)%fetchLocks.length]){
            Entry cached=read(file);
            long now=System.currentTimeMillis();
            if(cached!=null&&now<cached.expiresAt)return ok(cached.bytes);
            HttpsURLConnection conn=null;
            try{
                conn=(HttpsURLConnection)new URL("https://tile.openstreetmap.org"+path).openConnection();
                conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(8000);conn.setReadTimeout(12000);
                conn.setRequestMethod("GET");conn.setRequestProperty("User-Agent",UA);conn.setRequestProperty("Accept","image/png");
                // Native tile requests do not carry the App URL, cookies, bearer token, or precise coordinates.
                if(cached!=null){if(!cached.etag.isEmpty())conn.setRequestProperty("If-None-Match",cached.etag);
                    if(!cached.lastModified.isEmpty())conn.setRequestProperty("If-Modified-Since",cached.lastModified);}
                int status=conn.getResponseCode();long fetched=System.currentTimeMillis();
                String cc=conn.getHeaderField("Cache-Control"),exp=conn.getHeaderField("Expires"),vary=conn.getHeaderField("Vary");
                if(status==304&&cached!=null){cc=first(cc,cached.cacheControl);exp=first(exp,cached.expires);}
                boolean storeAllowed=!directive(cc,"no-store")&&(vary==null||!vary.trim().equals("*"));
                if(status==304&&cached!=null){
                    Entry e=new Entry(cached.bytes,expiry(cc,exp,conn.getHeaderField("Date"),conn.getHeaderField("Age"),fetched),first(conn.getHeaderField("ETag"),cached.etag),first(conn.getHeaderField("Last-Modified"),cached.lastModified),first(cc,""),first(exp,""));
                    if(storeAllowed)write(file,e);else remove(file);
                    return ok(e.bytes);
                }
                if(status!=200){return failure(status>=400&&status<=599?status:502);}
                String content=conn.getContentType();if(content==null||!content.toLowerCase(Locale.ROOT).startsWith("image/png")||conn.getContentLength()>MAX_TILE_BYTES)return failure(502);
                byte[] bytes;
                try(InputStream input=conn.getInputStream();ByteArrayOutputStream output=new ByteArrayOutputStream()){
                    byte[] b=new byte[8192];int n;
                    while((n=input.read(b))!=-1){if(output.size()+n>MAX_TILE_BYTES)return failure(502);output.write(b,0,n);}
                    bytes=output.toByteArray();
                }
                if(!png(bytes))return failure(502);
                Entry e=new Entry(bytes,expiry(cc,exp,conn.getHeaderField("Date"),conn.getHeaderField("Age"),fetched),first(conn.getHeaderField("ETag"),""),first(conn.getHeaderField("Last-Modified"),""),first(cc,""),first(exp,""));
                if(storeAllowed)write(file,e);else remove(file);
                return ok(bytes);
            }catch(IOException|RuntimeException ex){return failure(503);}finally{if(conn!=null){try{InputStream error=conn.getErrorStream();if(error!=null)error.close();}catch(IOException ignored){}conn.disconnect();}}
        }
    }
    private static boolean png(byte[] b){return b.length>=8&&(b[0]&255)==137&&b[1]==80&&b[2]==78&&b[3]==71&&b[4]==13&&b[5]==10&&b[6]==26&&b[7]==10;}
    static long expiry(String cc,String expires,String date,String age,long now){
        if(directive(cc,"no-cache")||directive(cc,"no-store"))return now;
        Long maxAge=numberDirective(cc,"max-age"),serverDate=parseDate(date),explicitExpiry=parseDate(expires);
        long currentAge=Math.max(nonnegativeSeconds(age),serverDate==null?0:Math.max(0,now-serverDate));
        if(maxAge==null&&explicitExpiry==null)return now+FALLBACK_TTL;
        long lifetime=maxAge!=null?safeMillis(maxAge):Math.max(0,explicitExpiry-(serverDate==null?now:serverDate));
        long remaining=Math.max(0,lifetime-currentAge);
        return remaining>Long.MAX_VALUE-now?Long.MAX_VALUE:now+remaining;
    }
    static boolean directive(String cc,String key){
        if(cc==null)return false;
        for(String field:cc.split(","))if(field.trim().split("=",2)[0].trim().equalsIgnoreCase(key))return true;
        return false;
    }
    private static Long numberDirective(String cc,String key){
        if(cc==null)return null;
        for(String field:cc.split(",")){
            String[] v=field.trim().split("=",2);
            if(v.length==2&&v[0].trim().equalsIgnoreCase(key))try{return Math.max(0,Long.parseLong(v[1].trim().replace("\"","")));}catch(NumberFormatException ignored){}
        }return null;
    }
    private static long nonnegativeSeconds(String s){try{return safeMillis(Math.max(0,Long.parseLong(s)));}catch(RuntimeException e){return 0;}}
    private static long safeMillis(long s){return s>Long.MAX_VALUE/1000?Long.MAX_VALUE:s*1000;}
    private static Long parseDate(String s){
        if(s==null)return null;
        for(String format:new String[]{"EEE, dd MMM yyyy HH:mm:ss zzz","EEEE, dd-MMM-yy HH:mm:ss zzz","EEE MMM d HH:mm:ss yyyy"}){
            try{SimpleDateFormat f=new SimpleDateFormat(format,Locale.US);f.setLenient(false);f.setTimeZone(TimeZone.getTimeZone("GMT"));return f.parse(s).getTime();}catch(Exception ignored){}
        }return null;
    }
    private static String first(String a,String b){return a!=null&&a.length()<512?a:b;}
    private static String digest(String path){
        try{StringBuilder out=new StringBuilder();for(byte i:MessageDigest.getInstance("SHA-256").digest(path.getBytes(StandardCharsets.UTF_8)))out.append(String.format(Locale.ROOT,"%02x",i&255));return out.toString();}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    private Entry read(File file){
        synchronized(disk){
            if(!file.isFile()||file.length()>MAX_TILE_BYTES+4096){file.delete();return null;}
            try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(file)))){
                if(in.readInt()!=2)throw new IOException();
                long expiry=in.readLong();String etag=in.readUTF(),modified=in.readUTF(),cc=in.readUTF(),exp=in.readUTF();int size=in.readInt();
                if(size<8||size>MAX_TILE_BYTES||etag.length()>512||modified.length()>512||cc.length()>512||exp.length()>512)throw new IOException();
                byte[] b=new byte[size];in.readFully(b);if(!png(b))throw new IOException();
                file.setLastModified(System.currentTimeMillis());return new Entry(b,expiry,etag,modified,cc,exp);
            }catch(IOException ex){file.delete();return null;}
        }
    }
    private void remove(File file){synchronized(disk){file.delete();}}
    private void write(File file,Entry e){
        synchronized(disk){
            if(!directory.isDirectory()&&!directory.mkdirs())return;
            File temp=new File(directory,file.getName()+".tmp");
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(temp)))){
                out.writeInt(2);out.writeLong(e.expiresAt);out.writeUTF(e.etag);out.writeUTF(e.lastModified);out.writeUTF(e.cacheControl);out.writeUTF(e.expires);out.writeInt(e.bytes.length);out.write(e.bytes);
            }catch(IOException ex){temp.delete();return;}
            File[] entries=directory.listFiles((dir,name)->name.endsWith(".tile")&&!name.equals(file.getName()));
            // Reserve room before publishing. Account for existing metadata in actual file sizes.
            if(entries!=null){
                Arrays.sort(entries,Comparator.comparingLong(File::lastModified));
                long bytes=temp.length();for(File f:entries)bytes+=f.length();
                for(File f:entries){if(bytes<=MAX_DISK_BYTES)break;long size=f.length();if(f.delete())bytes-=size;}
                if(bytes>MAX_DISK_BYTES){temp.delete();return;}
            }
            if(!temp.renameTo(file))temp.delete();else file.setLastModified(System.currentTimeMillis());
        }
    }
    private static WebResourceResponse ok(byte[] bytes){
        Map<String,String> h=new HashMap<>();
        // WebView must not accumulate a second uncontrolled disk cache; this class owns HTTP validation.
        h.put("Cache-Control","no-store");h.put("X-Content-Type-Options","nosniff");
        return new WebResourceResponse("image/png",null,200,"OK",h,new ByteArrayInputStream(bytes));
    }
    private static WebResourceResponse failure(int code){
        return new WebResourceResponse("text/plain","UTF-8",code,"Tile unavailable",Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));
    }
}
