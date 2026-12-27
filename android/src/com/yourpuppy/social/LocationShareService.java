package com.yourpuppy.social;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.os.*;
import android.graphics.Color;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Foreground, user-authorized sharing only. Never restarts from boot or by itself. */
public final class LocationShareService extends Service implements LocationListener {
 static final String CHANNEL="puppy_location_share", ADD="puppy.location.ADD", STOP="puppy.location.STOP", SUSPEND="puppy.location.SUSPEND", STOP_ALL="puppy.location.STOP_ALL";
 static final int NOTIFICATION=811; static final String ORIGIN=OriginConfig.ORIGIN;
 private final Map<Long,Grant> grants=new HashMap<>();
 private final Handler main=new Handler(Looper.getMainLooper());
 private final ExecutorService net=Executors.newSingleThreadExecutor();
 private LocationManager manager; private boolean listening=false;
 private static final class Grant {final long relation;final String lease,token;long sent=-1;boolean busy=false;volatile boolean active=true;Grant(long r,String l,String t){relation=r;lease=l;token=t;}}
 static boolean permitted(Context c){
   if(c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED&&c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)!=PackageManager.PERMISSION_GRANTED)return false;
   NotificationManager n=c.getSystemService(NotificationManager.class);
   if(n==null||!n.areNotificationsEnabled())return false;
   NotificationChannel ch=n.getNotificationChannel(CHANNEL);if(ch!=null&&ch.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;
   LocationManager lm=c.getSystemService(LocationManager.class);
   try{return lm!=null&&(lm.isProviderEnabled(LocationManager.GPS_PROVIDER)||lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER));}catch(Exception ex){return false;}
 }
 static boolean valid(String s){return s!=null&&s.matches("[a-f0-9]{64}");}
 static String marker(long relation,String lease){return relation+":"+lease;}
 static boolean stopped(Context c,long r,String lease){return c.getSharedPreferences("puppy_location_stop",MODE_PRIVATE).getBoolean(marker(r,lease),false);}
 private void mark(Grant g){getSharedPreferences("puppy_location_stop",MODE_PRIVATE).edit().putBoolean(marker(g.relation,g.lease),true).apply();}
 @Override public void onCreate(){super.onCreate();manager=getSystemService(LocationManager.class);NotificationManager n=getSystemService(NotificationManager.class);n.createNotificationChannel(new NotificationChannel(CHANNEL,"位置共享",NotificationManager.IMPORTANCE_LOW));}
 private Notification notice(){Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);Intent stop=new Intent(this,LocationShareService.class).setAction(STOP_ALL);
  return new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation).setColor(Color.rgb(199,75,16)).setContentTitle("Puppy Live · 位置共享中").setContentText("点击停止，即可结束所有位置共享").setOngoing(true).setVisibility(Notification.VISIBILITY_PRIVATE)
  .setContentIntent(PendingIntent.getActivity(this,811,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE)).addAction(new Notification.Action.Builder(null,"停止共享",PendingIntent.getService(this,812,stop,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE)).build()).build();}
 @Override public int onStartCommand(Intent i,int flags,int startId){
  if(i==null){stopSelf();return START_NOT_STICKY;}
  String action=i.getAction();
  if(STOP_ALL.equals(action)){for(Grant g:new ArrayList<>(grants.values()))end(g,true);finishIfEmpty();return START_NOT_STICKY;}
  long r=i.getLongExtra("relation",0);String lease=i.getStringExtra("lease"),token=i.getStringExtra("token");
  if(STOP.equals(action)||SUSPEND.equals(action)){Grant g=grants.get(r);if(g!=null&&g.lease.equals(lease)){if(STOP.equals(action))end(g,false);else suspend(g);}finishIfEmpty();return START_NOT_STICKY;}
  if(!ADD.equals(action)||r<=0||!valid(lease)||!valid(token)||stopped(this,r,lease)||!permitted(this)){finishIfEmpty();return START_NOT_STICKY;}
  try {if(Build.VERSION.SDK_INT>=29)startForeground(NOTIFICATION,notice(),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);else startForeground(NOTIFICATION,notice());}
  catch(RuntimeException ex){finishIfEmpty();return START_NOT_STICKY;}
  Grant old=grants.get(r);if(old!=null&&old.lease.equals(lease)&&old.token.equals(token))return START_NOT_STICKY;
  if(old!=null){if(old.lease.equals(lease))suspend(old);else end(old,false);}grants.put(r,new Grant(r,lease,token));
  if(!listening){listening=true;try{for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER})if(manager.isProviderEnabled(provider))manager.requestLocationUpdates(provider,20000,0,this,Looper.getMainLooper());}
   catch(SecurityException ex){for(Grant g:new ArrayList<>(grants.values()))end(g,true);finishIfEmpty();}
   main.postDelayed(health,15000);}
  return START_NOT_STICKY;
 }
 private final Runnable health=new Runnable(){public void run(){if(grants.isEmpty())return;if(!permitted(LocationShareService.this)){for(Grant g:new ArrayList<>(grants.values()))end(g,true);finishIfEmpty();return;}main.postDelayed(this,15000);}};
 private int post(Grant g,String action,Location loc){
  HttpURLConnection c=null;try{
   JSONObject data=new JSONObject().put("relation",g.relation).put("lease",g.lease);
   if(loc!=null)data.put("lat",loc.getLatitude()).put("lon",loc.getLongitude()).put("accuracy",loc.hasAccuracy()?loc.getAccuracy():100);
   c=(HttpURLConnection)new URL(ORIGIN+"/api/tools/location/"+action).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(10000);c.setRequestMethod("POST");c.setRequestProperty("Authorization","Bearer "+g.token);c.setRequestProperty("Content-Type","application/json");c.setDoOutput(true);
   byte[] bytes=data.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(bytes.length);try(java.io.OutputStream out=c.getOutputStream()){out.write(bytes);}return c.getResponseCode();
  }catch(Exception ex){return 0;}finally{if(c!=null)c.disconnect();}
 }
 @Override public void onLocationChanged(Location loc){
  if(!permitted(this)){for(Grant g:new ArrayList<>(grants.values()))end(g,true);finishIfEmpty();return;}
  if(loc==null||Math.abs(System.currentTimeMillis()-loc.getTime())>30000)return;
  final Location copy=new Location(loc);
  for(Grant g:new ArrayList<>(grants.values())){
   if(g.busy||SystemClock.elapsedRealtime()-g.sent<20000&&g.sent>=0)continue;
   g.busy=true;g.sent=SystemClock.elapsedRealtime();
   net.execute(()->{int code=g.active?post(g,"fix",copy):0;main.post(()->{g.busy=false;if(grants.get(g.relation)==g&&(code==401||code==403||code==404||code==410)){end(g,false);finishIfEmpty();}});});
  }
 }
 private void suspend(Grant g){if(grants.get(g.relation)!=g)return;g.active=false;grants.remove(g.relation);}
 private void end(Grant g,boolean remote){if(grants.get(g.relation)!=g)return;suspend(g);mark(g);if(remote)net.execute(()->post(g,"stop",null));}
 private void finishIfEmpty(){if(!grants.isEmpty())return;main.removeCallbacks(health);if(manager!=null)try{manager.removeUpdates(this);}catch(Exception ignored){}listening=false;stopForeground(true);stopSelf();}
 @Override public void onDestroy(){for(Grant g:grants.values())g.active=false;main.removeCallbacksAndMessages(null);if(manager!=null)try{manager.removeUpdates(this);}catch(Exception ignored){}net.shutdown();super.onDestroy();}
 @Override public void onProviderEnabled(String p){}
 @Override public void onProviderDisabled(String p){}
 @Override public void onStatusChanged(String p,int status,Bundle extras){}
 @Override public IBinder onBind(Intent i){return null;}
}
