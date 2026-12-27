package com.yourpuppy.social;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public final class SocialNotificationJob extends JobService {
 static final String ORIGIN=OriginConfig.ORIGIN;
 static final String CHANNEL="social_updates", SIGN="puppy_notification_sign", ACCOUNT="puppy_notification_account", ROUTE="puppy_notification_route";
 static final int JOB=17250, FIRST=17251, NOTICE=17252;
 static final Object LOCK=new Object();
 static volatile long generation;
 static volatile HttpsURLConnection running;
 volatile boolean stopped;
 static SharedPreferences prefs(Context c){return c.getSharedPreferences("puppy_system_notifications",Context.MODE_PRIVATE);}
 static boolean allowed(Context c){NotificationManager n=c.getSystemService(NotificationManager.class);if(n==null||!n.areNotificationsEnabled())return false;NotificationChannel ch=n.getNotificationChannel(CHANNEL);return ch==null||ch.getImportance()!=NotificationManager.IMPORTANCE_NONE;}
 static boolean opted(Context c,long uid){return uid>0&&prefs(c).getBoolean("opt."+uid,false);}
 static boolean effective(Context c,long uid){
  synchronized(LOCK){try{JobScheduler j=c.getSystemService(JobScheduler.class);
   return opted(c,uid)&&allowed(c)&&prefs(c).getLong("active",0)==uid&&prefs(c).contains("credential")&&j!=null&&j.getPendingJob(JOB)!=null;
  }catch(RuntimeException e){return false;}}
 }
 static boolean failed(Context c,long uid){prefs(c).edit().remove("opt."+uid).apply();suspend(c);return false;}

 static void suspend(Context c){
  synchronized(LOCK){generation++;HttpsURLConnection h=running;running=null;if(h!=null)try{h.disconnect();}catch(RuntimeException ignored){}
   prefs(c).edit().remove("active").remove("credential").remove(SIGN).apply();JobScheduler j=c.getSystemService(JobScheduler.class);if(j!=null){j.cancel(JOB);j.cancel(FIRST);}NotificationManager n=c.getSystemService(NotificationManager.class);if(n!=null)n.cancel(NOTICE);}
 }
 static boolean configure(Context c,long uid,String token,boolean enable){
  if(uid<=0)return false;
  synchronized(LOCK){
   SharedPreferences p=prefs(c);
   if(!enable){p.edit().remove("opt."+uid).apply();if(p.getLong("active",0)==uid)suspend(c);return true;}
   if(!allowed(c)||token==null||!token.matches("[A-Za-z0-9._~-]{16,512}"))return false;
   if(p.getLong("active",0)==uid&&p.contains("credential")&&opted(c,uid)){try{JobScheduler existing=c.getSystemService(JobScheduler.class);if(existing!=null&&existing.getPendingJob(JOB)!=null&&token.equals(crypt(p.getString("credential",""),false)))return true;}catch(Exception ignored){}}
   suspend(c);
   try{
    String cipher=crypt(token,true);
    if(!p.edit().putString("credential",cipher).putLong("active",uid).commit())return failed(c,uid);
    JobScheduler j=c.getSystemService(JobScheduler.class);
    if(j==null)return failed(c,uid);
    ComponentName cn=new ComponentName(c,SocialNotificationJob.class);
    JobInfo periodic=new JobInfo.Builder(JOB,cn).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L).build();
    if(j.schedule(periodic)!=JobScheduler.RESULT_SUCCESS)return failed(c,uid);
    if(!p.edit().putBoolean("opt."+uid,true).commit())return failed(c,uid);
    j.schedule(new JobInfo.Builder(FIRST,cn).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(1500).build());
    return true;
   }catch(Exception e){return failed(c,uid);}
  }
 }
 private static String crypt(String value,boolean encrypt)throws Exception{
  String name="puppy-social-notify-token-v1";
  KeyStore key=KeyStore.getInstance("AndroidKeyStore");key.load(null);
  if(!key.containsAlias(name)){if(!encrypt)throw new IllegalStateException();KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(name,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());g.generateKey();}
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
  if(encrypt){c.init(Cipher.ENCRYPT_MODE,key.getKey(name,null));return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+"."+Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);}
  String[] pair=value.split("\\.",2);c.init(Cipher.DECRYPT_MODE,key.getKey(name,null),new GCMParameterSpec(128,Base64.decode(pair[0],Base64.DEFAULT)));return new String(c.doFinal(Base64.decode(pair[1],Base64.DEFAULT)),StandardCharsets.UTF_8);
 }
 @Override public boolean onStartJob(JobParameters param){
  stopped=false;long stamp=generation;
  new Thread(()->{try{poll(stamp);}catch(Exception ignored){}finally{if(!stopped)jobFinished(param,false);}},"puppy-notifications").start();return true;
 }
 @Override public boolean onStopJob(JobParameters param){stopped=true;return false;}
 void poll(long stamp)throws Exception{
  SharedPreferences p=prefs(this);long uid=p.getLong("active",0);
  if(!opted(this,uid)||!allowed(this)||stopped)return;
  String token=crypt(p.getString("credential",""),false);
  String cursor=p.getString("cursor."+uid,"");
  HttpsURLConnection h=(HttpsURLConnection)new URL(ORIGIN+"/api/notifications"+(cursor.isEmpty()?"":"?cursor="+URLEncoder.encode(cursor,"UTF-8"))).openConnection();
  synchronized(LOCK){if(stamp!=generation)return;running=h;}
  JSONObject data;
  try{
   h.setUseCaches(false);h.setInstanceFollowRedirects(false);h.setConnectTimeout(8000);h.setReadTimeout(8000);h.setRequestProperty("Authorization","Bearer "+token);
   int code=h.getResponseCode();
   if(code==401){synchronized(LOCK){if(stamp==generation)suspend(this);}return;}
   if(code!=200)return;
   try(InputStream in=h.getInputStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
    byte[] b=new byte[1024];int n;while((n=in.read(b))!=-1){if(bytes.size()+n>64*1024)return;bytes.write(b,0,n);}data=new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
   }
  }finally{h.disconnect();synchronized(LOCK){if(running==h)running=null;}}
  synchronized(LOCK){
   if(stopped||stamp!=generation||p.getLong("active",0)!=uid||!allowed(this)||!cursor.equals(p.getString("cursor."+uid,"")))return;
   JSONArray events=data.optJSONArray("events");String next=data.optString("cursor",cursor);
   if(events==null||(!next.isEmpty()&&!next.matches("[0-9]{1,18}")))return;
   if(!cursor.isEmpty()&&events.length()>0){JSONObject event=events.optJSONObject(events.length()-1);if(event!=null)post(uid,event);}
   if(!next.isEmpty())p.edit().putString("cursor."+uid,next).apply();
  }
 }
 private void post(long uid,JSONObject event){
  String route=event.optString("type");if(!route.matches("chat|group|contract|relationship|friend|task"))return;
  String sign=UUID.randomUUID().toString();prefs(this).edit().putString(SIGN,sign).apply();
  Intent open=new Intent(this,MainActivity.class).putExtra(SIGN,sign).putExtra(ACCOUNT,uid).putExtra(ROUTE,route)
   .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent action=PendingIntent.getActivity(this,NOTICE,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  NotificationManager manager=getSystemService(NotificationManager.class);if(manager==null)return;
  NotificationChannel channel=new NotificationChannel(CHANNEL,"Puppy Live 提醒",NotificationManager.IMPORTANCE_DEFAULT);
  channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);manager.createNotificationChannel(channel);
  if(!allowed(this))return;
  int icon=getResources().getIdentifier("puppy_foreground","drawable",getPackageName());
  if(icon==0)icon=android.R.drawable.ic_dialog_info;
  Notification n=new Notification.Builder(this,CHANNEL).setContentTitle("Puppy Live")
   .setContentText("你有新的更新，打开应用查看。").setSmallIcon(icon).setVisibility(Notification.VISIBILITY_PRIVATE)
   .setContentIntent(action).setAutoCancel(true).build();
  manager.notify(NOTICE,n);
 }
}
