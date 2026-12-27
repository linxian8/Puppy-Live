package com.yourpuppy.social;
import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.content.Intent;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.net.Uri;
import android.webkit.*;
import android.view.View;
import android.widget.*;
import android.graphics.Color;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
 private static final String ORIGIN=OriginConfig.ORIGIN;
 private static final String START=ORIGIN+"/app";
 private WebView web;
 private DeviceBridge devices;
 private GeolocationPermissions.Callback locationPermission;
 private String locationOrigin;
 private PermissionRequest audioPermission;
 private byte[] certificateBytes;
 private byte[] archiveBytes;
 private static final int ARCHIVE_SAVE=706;
 private static final int CERTIFICATE_SAVE=703;
 private final class NativeFiles{
  @JavascriptInterface public boolean saveCertificate(String dataURL){return save(dataURL,true,false);}
  @JavascriptInterface public boolean saveImage(String dataURL){return save(dataURL,false,false);}
  @JavascriptInterface public boolean saveAccountCard(String dataURL){return save(dataURL,false,true);}
  @JavascriptInterface public boolean saveArchiveFile(String dataURL,String name){
   // Only the locally embedded, trusted first-party UI can request a user-confirmed save.
   if(dataURL==null||dataURL.length()>14000000||name==null)return false;
   int comma=dataURL.indexOf(',');if(comma<0||comma>70)return false;
   String prefix=dataURL.substring(0,comma);
   if(!prefix.startsWith("data:")||!prefix.endsWith(";base64"))return false;
   String mime=prefix.substring(5,prefix.length()-7);
   if(!archiveMimeAllowed(mime))return false;
   String safe=archiveName(name);
   byte[] bytes;
   try{bytes=android.util.Base64.decode(dataURL.substring(comma+1),android.util.Base64.DEFAULT);}catch(IllegalArgumentException ex){return false;}
   if(bytes.length<1||bytes.length>10*1024*1024)return false;
   runOnUiThread(()->{
    if(web==null||!trusted(web.getUrl())||!hasWindowFocus()||archiveBytes!=null||certificateBytes!=null)return;
    archiveBytes=bytes;
    Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);save.setType(mime);save.addCategory(Intent.CATEGORY_OPENABLE);save.putExtra(Intent.EXTRA_TITLE,safe);
    try{startActivityForResult(save,ARCHIVE_SAVE);}catch(RuntimeException ex){archiveBytes=null;Toast.makeText(MainActivity.this,"暂时无法保存",Toast.LENGTH_SHORT).show();}
   });
   return true;
  }
  private boolean save(String dataURL,boolean certificate,boolean accountCard){
   if(dataURL==null||dataURL.length()>4300000)return false;
   int comma=dataURL.indexOf(',');if(comma<0||comma>40)return false;
   String prefix=dataURL.substring(0,comma),mime,ext;
   if("data:image/png;base64".equals(prefix)){mime="image/png";ext="png";}
   else if(!certificate&&!accountCard&&"data:image/jpeg;base64".equals(prefix)){mime="image/jpeg";ext="jpg";}
   else if(!certificate&&!accountCard&&"data:image/webp;base64".equals(prefix)){mime="image/webp";ext="webp";}
   else return false;
   byte[] bytes;
   try{bytes=android.util.Base64.decode(dataURL.substring(comma+1),android.util.Base64.DEFAULT);}
   catch(IllegalArgumentException ex){return false;}
   if(bytes.length<12||bytes.length>3145728)return false;
   boolean valid="png".equals(ext)?bytes[0]==(byte)137&&bytes[1]==80&&bytes[2]==78&&bytes[3]==71:"jpg".equals(ext)?bytes[0]==(byte)255&&bytes[1]==(byte)216&&bytes[2]==(byte)255:bytes[0]==82&&bytes[1]==73&&bytes[2]==70&&bytes[3]==70&&bytes[8]==87&&bytes[9]==69&&bytes[10]==66&&bytes[11]==80;
   if(!valid)return false;
   runOnUiThread(()->{
    if(!trusted(web.getUrl())||!hasWindowFocus()||certificateBytes!=null||archiveBytes!=null)return;
    if(accountCard&&Build.VERSION.SDK_INT>=29){
     new Thread(()->saveCardToPictures(bytes),"puppy-account-card").start();return;
    }
    certificateBytes=bytes;
    Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);save.setType(mime);save.addCategory(Intent.CATEGORY_OPENABLE);save.putExtra(Intent.EXTRA_TITLE,(accountCard?"Puppy-Live-账号卡.":certificate?"Puppy-Live-契约.":"Puppy-Live-打卡.")+ext);
    try{startActivityForResult(save,CERTIFICATE_SAVE);}catch(RuntimeException ex){certificateBytes=null;Toast.makeText(MainActivity.this,"暂时无法保存，请稍后重试",Toast.LENGTH_SHORT).show();}
   });
   return true;
  }
  @android.annotation.TargetApi(29)
  private void saveCardToPictures(byte[] bytes){
   Uri uri=null;boolean saved=false;
   try{
    android.content.ContentValues values=new android.content.ContentValues();
    values.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME,"Puppy-Live-账号卡-"+System.currentTimeMillis()+".png");
    values.put(android.provider.MediaStore.Images.Media.MIME_TYPE,"image/png");
    values.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH,android.os.Environment.DIRECTORY_PICTURES+"/Puppy Live");
    values.put(android.provider.MediaStore.Images.Media.IS_PENDING,1);
    uri=getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
    if(uri==null)throw new java.io.IOException();
    try(java.io.OutputStream out=getContentResolver().openOutputStream(uri,"w")){if(out==null)throw new java.io.IOException();out.write(bytes);}
    values.clear();values.put(android.provider.MediaStore.Images.Media.IS_PENDING,0);
    if(getContentResolver().update(uri,values,null,null)!=1)throw new java.io.IOException();
    saved=true;
   }catch(Exception ex){if(uri!=null)try{getContentResolver().delete(uri,null,null);}catch(Exception ignored){}}
   final boolean ok=saved;runOnUiThread(()->Toast.makeText(MainActivity.this,ok?"账号卡已保存到相册":"账号卡保存失败，请重试",Toast.LENGTH_SHORT).show());
  }
 }
 private final class NativeLocation {
  @JavascriptInterface public boolean permitted(){return LocationShareService.permitted(MainActivity.this);}
  @JavascriptInterface public void prepare(){runOnUiThread(()->{if(!trusted(web.getUrl())||!hasWindowFocus())return;if(!locationGranted()){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},704);return;}if(Build.VERSION.SDK_INT>=33&&!granted(Manifest.permission.POST_NOTIFICATIONS)){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},704);return;}Toast.makeText(MainActivity.this,"请开启手机定位与通知权限",Toast.LENGTH_SHORT).show();});}
  @JavascriptInterface public boolean stopped(long r,String lease){return LocationShareService.stopped(MainActivity.this,r,lease);}
  @JavascriptInterface public void start(long r,String lease,String token){runOnUiThread(()->{if(!trusted(web.getUrl())||!hasWindowFocus()||r<=0||!LocationShareService.valid(lease)||!LocationShareService.valid(token)||!LocationShareService.permitted(MainActivity.this)||LocationShareService.stopped(MainActivity.this,r,lease))return;try{startForegroundService(new Intent(MainActivity.this,LocationShareService.class).setAction(LocationShareService.ADD).putExtra("relation",r).putExtra("lease",lease).putExtra("token",token));}catch(RuntimeException ex){Toast.makeText(MainActivity.this,"暂时无法启动位置共享",Toast.LENGTH_SHORT).show();}});}
  @JavascriptInterface public void suspend(long r,String lease){runOnUiThread(()->{if(r<=0||!LocationShareService.valid(lease))return;try{startService(new Intent(MainActivity.this,LocationShareService.class).setAction(LocationShareService.SUSPEND).putExtra("relation",r).putExtra("lease",lease));}catch(RuntimeException ignored){}});}
  @JavascriptInterface public void stop(long r,String lease){runOnUiThread(()->{if(r<=0||!LocationShareService.valid(lease))return;getSharedPreferences("puppy_location_stop",MODE_PRIVATE).edit().putBoolean(LocationShareService.marker(r,lease),true).apply();try{startService(new Intent(MainActivity.this,LocationShareService.class).setAction(LocationShareService.STOP).putExtra("relation",r).putExtra("lease",lease));}catch(RuntimeException ignored){}});}
 }

 static boolean archiveMimeAllowed(String mime){
  return mime!=null&&java.util.Arrays.asList("image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","audio/ogg","audio/mpeg","audio/wav","audio/x-wav","audio/mp4","audio/webm","application/octet-stream","text/plain","application/pdf").contains(mime);
 }
 static String archiveName(String value){
  StringBuilder cleaned=new StringBuilder();for(int i=0;i<value.length();i++){char c=value.charAt(i);cleaned.append(c==47||c==92||Character.isISOControl(c)?'_':c);}String safe=cleaned.toString().trim();
  safe=safe.replaceAll("^[. ]+","").replaceAll("[. ]+$","");
  if(safe.length()>120)safe=safe.substring(0,120);
  return safe.isEmpty()?"Puppy-Live-档案":safe;
 }
 private static void configureFilePicker(Intent picker,WebChromeClient.FileChooserParams params){
  String[] types=params==null?null:params.getAcceptTypes();
  java.util.LinkedHashSet<String> mimeTypes=new java.util.LinkedHashSet<>();
  boolean any=false;
  if(types!=null)for(String entry:types){
   if(entry==null)continue;
   for(String v:entry.split(",")){
    String t=v.trim().toLowerCase(java.util.Locale.ROOT);
    if(t.equals("*/*"))any=true;
    else if(t.matches("(image|video|audio|text|application)/[a-z0-9.+*_-]+"))mimeTypes.add(t);
   }
  }
  if(any||mimeTypes.isEmpty())picker.setType("*/*");
  else if(mimeTypes.size()==1)picker.setType(mimeTypes.iterator().next());
  else{
   boolean images=true;for(String t:mimeTypes)if(!t.startsWith("image/"))images=false;
   picker.setType(images?"image/*":"*/*");
   picker.putExtra(Intent.EXTRA_MIME_TYPES,mimeTypes.toArray(new String[0]));
  }
 }
 private static final int NOTIFICATION_REQUEST=705;
 private volatile String pendingNotificationRoute;
 private volatile long pendingNotificationAccount;
 private final class NativeNotifications {
  @JavascriptInterface public boolean enabled(long uid){return SocialNotificationJob.effective(MainActivity.this,uid);}
  @JavascriptInterface public boolean preferred(long uid){return SocialNotificationJob.opted(MainActivity.this,uid);}
  @JavascriptInterface public boolean systemAllowed(){return SocialNotificationJob.allowed(MainActivity.this);}
  @JavascriptInterface public void requestPermission(){runOnUiThread(()->{
   if(trusted(web.getUrl())&&hasWindowFocus()&&Build.VERSION.SDK_INT>=33&&!granted(Manifest.permission.POST_NOTIFICATIONS))
    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATION_REQUEST);
  });}
  @JavascriptInterface public boolean configure(long uid,String token,boolean enable){
   return SocialNotificationJob.configure(MainActivity.this,uid,token,enable);
  }
  @JavascriptInterface public void suspend(){SocialNotificationJob.suspend(MainActivity.this);}
  @JavascriptInterface public String consumeRoute(long uid){
   synchronized(MainActivity.this){if(uid<=0||pendingNotificationAccount!=uid)return "";
    String route=pendingNotificationRoute;pendingNotificationAccount=0;pendingNotificationRoute=null;return route==null?"":route;}
  }
 }
 private void acceptNotificationRoute(Intent intent){
  if(intent==null)return;
  String sign=intent.getStringExtra(SocialNotificationJob.SIGN),kind=intent.getStringExtra(SocialNotificationJob.ROUTE);
  long uid=intent.getLongExtra(SocialNotificationJob.ACCOUNT,0);
  android.content.SharedPreferences prefs=SocialNotificationJob.prefs(this);
  synchronized(SocialNotificationJob.LOCK){
   if(sign==null||kind==null||!kind.matches("chat|group|contract|relationship|friend|task")||uid<=0
      ||uid!=prefs.getLong("active",0)||!sign.equals(prefs.getString(SocialNotificationJob.SIGN,null)))return;
   prefs.edit().remove(SocialNotificationJob.SIGN).apply();
  }
  synchronized(this){pendingNotificationAccount=uid;pendingNotificationRoute=kind;}
  if(web!=null)web.evaluateJavascript("typeof notificationResume==='function'&&notificationResume()",null);
 }
 @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);acceptNotificationRoute(intent);}
 private static final int LOCATION_REQUEST=701, AUDIO_REQUEST=702;
 private boolean trusted(String url){try{Uri u=Uri.parse(url);return "https".equals(u.getScheme())&&OriginConfig.HOST.equals(u.getHost())&&u.getPort()==-1;}catch(Exception ex){return false;}}
 private boolean granted(String permission){return checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
 private boolean locationGranted(){return granted(Manifest.permission.ACCESS_FINE_LOCATION)||granted(Manifest.permission.ACCESS_COARSE_LOCATION);}

 private ValueCallback<Uri[]> fileCallback;
 private boolean errorShowing=false;
 @Override public void onCreate(Bundle b){
  super.onCreate(b); web=new WebView(this);
  web.setBackgroundColor(Color.rgb(247,228,216));setContentView(web);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setUserAgentString(s.getUserAgentString()+" YourPuppySocial/21");s.setSupportMultipleWindows(false);s.setGeolocationEnabled(true);
  CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  devices=new DeviceBridge(this,web); web.addJavascriptInterface(devices,"PuppyDevice");web.addJavascriptInterface(new NativeFiles(),"PuppyNative");web.addJavascriptInterface(new NativeLocation(),"PuppyLocation");web.addJavascriptInterface(new NativeNotifications(),"PuppyNotifications");
  final MapTileCache mapTiles=new MapTileCache(getCacheDir());
  web.setWebViewClient(new WebViewClient(){
    @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest request){
      if(MapTileCache.matches(request))return mapTiles.serve(request);
      Uri uri=request.getUrl();
      if(!"GET".equals(request.getMethod())||!"https".equals(uri.getScheme())||!OriginConfig.HOST.equals(uri.getHost())||uri.getPort()!=-1)return null;
      String path=uri.getPath(),asset=null,mime=null;
      if("/app".equals(path)){asset="index.html";mime="text/html";}
      else if("/style.css".equals(path)){asset="style.css";mime="text/css";}
      else if("/cache.js".equals(path)){asset="cache.js";mime="application/javascript";}
      else if("/app.js".equals(path)){asset="app.js";mime="application/javascript";}
      else if("/tool-modules.js".equals(path)){asset="tool-modules.js";mime="application/javascript";}
      else if("/tools.css".equals(path)){asset="tools.css";mime="text/css";}
      if(asset==null)return null;
      try{
        InputStream content=getAssets().open(asset);
        Map<String,String> headers=new HashMap<>();
        headers.put("Cache-Control","no-store");
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; media-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'");
        return new WebResourceResponse(mime,"UTF-8",200,"OK",headers,content);
      }catch(java.io.IOException ex){return new WebResourceResponse("text/plain","UTF-8",500,"Asset unavailable",new HashMap<>(),null);}
    }

    public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request){if(!request.isForMainFrame()) return false;Uri u=request.getUrl();if("https".equals(u.getScheme())&&OriginConfig.HOST.equals(u.getHost())){if("/download".equals(u.getPath())){openExternal(u);return true;}return false;}return true;}
    public void onReceivedError(WebView w,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame())showError();}
    public void onReceivedHttpError(WebView w,WebResourceRequest r,WebResourceResponse e){if(r.isForMainFrame()&&e.getStatusCode()>=400)showError();}
    public void onPageFinished(WebView w,String u){if(!errorShowing)w.setVisibility(View.VISIBLE);}
  });
  web.setWebChromeClient(new WebChromeClient(){
    @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){
      if(!trusted(origin)||!trusted(web.getUrl())){callback.invoke(origin,false,false);return;}
      if(locationGranted()){callback.invoke(origin,true,false);return;}
      if(locationPermission!=null){locationPermission.invoke(locationOrigin,false,false);}
      locationPermission=callback;locationOrigin=origin;requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},LOCATION_REQUEST);
    }
    @Override public void onPermissionRequest(PermissionRequest request){
      runOnUiThread(()->{
        if(!trusted(request.getOrigin().toString())||!trusted(web.getUrl())||request.getResources().length!=1||!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(request.getResources()[0])){request.deny();return;}
        if(granted(Manifest.permission.RECORD_AUDIO)){request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});return;}
        if(audioPermission!=null) audioPermission.deny();audioPermission=request;requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},AUDIO_REQUEST);
      });
    }
    @Override public void onPermissionRequestCanceled(PermissionRequest request){if(audioPermission==request)audioPermission=null;}

    @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,FileChooserParams params){if(fileCallback!=null)fileCallback.onReceiveValue(null);fileCallback=callback;Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT);configureFilePicker(picker,params);picker.addCategory(Intent.CATEGORY_OPENABLE);try{startActivityForResult(picker,101);return true;}catch(Exception e){fileCallback.onReceiveValue(null);fileCallback=null;return false;}}
  });
  web.setDownloadListener((url,userAgent,contentDisposition,mime,length)->{Uri u=Uri.parse(url);if("https".equals(u.getScheme())&&OriginConfig.HOST.equals(u.getHost()))openExternal(u);});
  acceptNotificationRoute(getIntent());
  web.loadUrl(START);
 }
 private void showError(){if(errorShowing)return;errorShowing=true;new AlertDialog.Builder(this).setTitle("暂时无法连接").setMessage("请检查网络后重试。").setCancelable(false).setPositiveButton("重试",(d,w)->{errorShowing=false;web.loadUrl(START);}).setNegativeButton("退出",(d,w)->finish()).show();}
 private void openExternal(Uri uri){try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception e){Toast.makeText(this,"无法打开下载链接",Toast.LENGTH_SHORT).show();}}
 @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
  super.onRequestPermissionsResult(requestCode,permissions,grantResults);
  if(requestCode==LOCATION_REQUEST&&locationPermission!=null){locationPermission.invoke(locationOrigin,locationGranted()&&trusted(web.getUrl()),false);locationPermission=null;locationOrigin=null;}
  else if(requestCode==AUDIO_REQUEST&&audioPermission!=null){if(granted(Manifest.permission.RECORD_AUDIO)&&trusted(web.getUrl()))audioPermission.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});else audioPermission.deny();audioPermission=null;}
  else if(requestCode==NOTIFICATION_REQUEST){if(web!=null)web.evaluateJavascript("typeof notificationPermissionChanged==='function'&&notificationPermissionChanged()",null);}
  else if(devices!=null)devices.onPermissionsResult(requestCode);
 }
 @Override protected void onPause(){if(devices!=null)devices.stopAll();if(web!=null)web.evaluateJavascript("typeof locationNativePause==='function'&&locationNativePause()",null);super.onPause();}
 @Override protected void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("typeof locationNativeResume==='function'&&locationNativeResume();typeof notificationResume==='function'&&notificationResume()",null);}
 @Override protected void onActivityResult(int req,int result,Intent data){super.onActivityResult(req,result,data);if(req==ARCHIVE_SAVE){byte[] bytes=archiveBytes;archiveBytes=null;if(result==RESULT_OK&&data!=null&&data.getData()!=null&&bytes!=null){try(java.io.OutputStream out=getContentResolver().openOutputStream(data.getData(),"w")){if(out==null)throw new java.io.IOException();out.write(bytes);Toast.makeText(this,"档案已保存",Toast.LENGTH_SHORT).show();}catch(Exception ex){Toast.makeText(this,"保存失败，请重试",Toast.LENGTH_SHORT).show();}}return;}if(req==CERTIFICATE_SAVE){byte[] bytes=certificateBytes;certificateBytes=null;if(result==RESULT_OK&&data!=null&&data.getData()!=null&&bytes!=null){try(java.io.OutputStream out=getContentResolver().openOutputStream(data.getData(),"w")){if(out==null)throw new java.io.IOException();out.write(bytes);Toast.makeText(this,"图片已保存",Toast.LENGTH_SHORT).show();}catch(Exception ex){Toast.makeText(this,"图片保存失败，请重试",Toast.LENGTH_SHORT).show();}}return;}if(req==101&&fileCallback!=null){fileCallback.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);fileCallback=null;}}
 @Override public void onBackPressed(){web.evaluateJavascript("window.appBack&&window.appBack()",value->{if(!"true".equals(value)){if(web.canGoBack())web.goBack();else super.onBackPressed();}});}
 @Override protected void onDestroy(){archiveBytes=null;certificateBytes=null;if(devices!=null)devices.stopAll();if(locationPermission!=null){locationPermission.invoke(locationOrigin,false,false);locationPermission=null;}if(audioPermission!=null){audioPermission.deny();audioPermission=null;}if(fileCallback!=null)fileCallback.onReceiveValue(null);web.destroy();super.onDestroy();}
}
