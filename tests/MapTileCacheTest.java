package com.yourpuppy.social;

import java.io.*;
import java.lang.reflect.*;
import java.nio.file.*;
import java.util.*;

/** Offline unit test: verifies freshness and actual private on-disk LRU, no OSM requests. */
public class MapTileCacheTest {
    private static void check(boolean yes,String what){if(!yes)throw new AssertionError(what);}
    public static void main(String[] args) throws Exception {
        long now=1780000000000L;
        check(MapTileCache.expiry(null,null,null,null,now)==now+604800000L,"fallback >=7 days");
        check(MapTileCache.expiry("public, max-age=60",null,null,"10",now)==now+50000,"max-age minus age");
        check(MapTileCache.expiry("MAX-AGE=\"20\"",null,null,"30",now)==now,"stale");
        check(MapTileCache.expiry("no-cache, max-age=777",null,null,null,now)==now,"no-cache revalidate");
        check(MapTileCache.expiry("no-store",null,null,null,now)==now,"no-store");
        check(MapTileCache.directive("private, No-Store","no-store"),"directive parsing");
        check(MapTileCache.expiry("garbled",null,null,"60",now)==now+604800000L,"unreadable headers fallback");
        check(MapTileCache.expiry(null,"Tue, 14 Nov 2023 22:14:20 GMT",null,null,1700000000000L)==1700000060000L,"expires");
        File dir=Files.createTempDirectory("puppy-tile-cache-test").toFile();
        try {
            MapTileCache cache=new MapTileCache(dir);
            Class<?> cls=Class.forName("com.yourpuppy.social.MapTileCache$Entry");
            Constructor<?> ctor=cls.getDeclaredConstructor(byte[].class,long.class,String.class,String.class,String.class,String.class);ctor.setAccessible(true);
            Method write=MapTileCache.class.getDeclaredMethod("write",File.class,cls),read=MapTileCache.class.getDeclaredMethod("read",File.class);
            write.setAccessible(true);read.setAccessible(true);
            byte[] data=new byte[1024*1024];data[0]=(byte)137;data[1]=80;data[2]=78;data[3]=71;data[4]=13;data[5]=10;data[6]=26;data[7]=10;
            Object entry=ctor.newInstance(data,now+1000,"\"etag\"","modified","max-age=60","");
            File cacheDir=new File(dir,"osm-viewed-tiles-v1");
            for(int i=0;i<60;i++){
                File f=new File(cacheDir,i+".tile");write.invoke(cache,f,entry);
                // Deterministic ordering, even on clocks with millisecond resolution.
                if(f.exists())f.setLastModified(1000+i);
                if(i==40){File recentlyUsed=new File(cacheDir,"0.tile");check(read.invoke(cache,recentlyUsed)!=null,"reuse fresh record");recentlyUsed.setLastModified(System.currentTimeMillis());}
            }
            File[] files=cacheDir.listFiles();long total=0;for(File f:files)total+=f.length();
            check(total<=MapTileCache.MAX_DISK_BYTES,"50 MiB cap");
            check(new File(cacheDir,"59.tile").exists(),"most recent tile retained");
            check(new File(cacheDir,"0.tile").exists(),"recently-read tile retained");
            check(!new File(cacheDir,"1.tile").exists(),"least recent tile evicted");
            Object retrieved=read.invoke(cache,new File(cacheDir,"59.tile"));
            Field bytes=cls.getDeclaredField("bytes");bytes.setAccessible(true);check(Arrays.equals(data,(byte[])bytes.get(retrieved)),"round trip bytes");
            File corrupt=new File(cacheDir,"corrupt.tile");Files.write(corrupt.toPath(),new byte[]{1,2,3});check(read.invoke(cache,corrupt)==null&&!corrupt.exists(),"corruption fails closed");
            System.out.println("PASS tile cache freshness, file roundtrip, corruption, 50 MiB disk cap, LRU");
        } finally {
            Files.walk(dir.toPath()).sorted(Comparator.reverseOrder()).forEach(p->{try{Files.delete(p);}catch(IOException ignored){}});
        }
    }
}
