package com.yourpuppy.social;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** Strict foreground BLE battery-only bridge. No GATT writes, subscriptions, bonding, or commands. */
public final class DeviceBridge {
    private static final UUID SERVICE=UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb");
    private static final UUID LEVEL=UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb");
    // Wall47's documented Coyote 3.0 battery-only characteristic; no other vendor attributes are accessed.
    private static final UUID COYOTE_BATTERY_SERVICE=UUID.fromString("0000180a-0000-1000-8000-00805f9b34fb");
    private static final UUID COYOTE_BATTERY_LEVEL=UUID.fromString("00001500-0000-1000-8000-00805f9b34fb");
    private static final int PERMISSIONS=913;
    private final Activity activity;
    private final WebView web;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final String salt;
    private volatile String output="{\"state\":\"idle\"}";
    private String operation="",pendingPermissionOp="";
    private final Map<String,Candidate> results=new LinkedHashMap<>();
    private BluetoothLeScanner scanner;
    private ScanCallback scanning;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic batteryField;
    private Runnable timeout;
    private static class Candidate{
        final BluetoothDevice device;final String key,kind,name;final int rssi;
        Candidate(BluetoothDevice d,String k,String t,String n,int r){device=d;key=k;kind=t;name=n;rssi=r;}
    }
    public DeviceBridge(Activity a,WebView w){
        activity=a;web=w;
        android.content.SharedPreferences prefs=a.getSharedPreferences("puppy_device_local",Context.MODE_PRIVATE);
        String s=prefs.getString("local_salt",null);
        if(s==null){s=UUID.randomUUID().toString()+UUID.randomUUID().toString();prefs.edit().putString("local_salt",s).apply();}
        salt=s;
    }
    private boolean foreground(){
        return !activity.isFinishing()&&activity.hasWindowFocus()&&(OriginConfig.ORIGIN+"/app").equals(web.getUrl());
    }
    private boolean validOp(String op){return op!=null&&op.matches("[a-f0-9-]{36}");}
    /** Launch the installed official app only; no commands or data are passed. */
    @JavascriptInterface public void openOfficial(String kind){
        if(!"dglab".equals(kind))return;
        main.post(()->{
            if(!foreground())return;
            for(String pack:new String[]{"com.bjsm.dungeonlabs4","com.bjsm.dungeonlabs","com.bjsm.dungeonlab"}){
                try{android.content.Intent i=activity.getPackageManager().getLaunchIntentForPackage(pack);if(i!=null){activity.startActivity(i);return;}}catch(RuntimeException ignored){}
            }
            android.widget.Toast.makeText(activity,"未找到已安装的郊狼官方 App",android.widget.Toast.LENGTH_SHORT).show();
        });
    }
    @JavascriptInterface public String snapshot(){return output;}
    /** Local OS-observed BLE connection state only; no scanning, connecting, or remote sharing. */
    @JavascriptInterface public String connectionStatus(String nativeKey){
        if(nativeKey==null||!nativeKey.matches("[a-f0-9]{64}")||!hasPermissions())return "unknown";
        try{
            BluetoothManager manager=(BluetoothManager)activity.getSystemService(Context.BLUETOOTH_SERVICE);
            if(manager==null||manager.getAdapter()==null)return "unknown";
            if(!manager.getAdapter().isEnabled())return "disconnected";
            for(BluetoothDevice device:manager.getConnectedDevices(BluetoothProfile.GATT)){
                if(nativeKey.equals(key(device.getAddress())))return "connected";
            }
            return "disconnected";
        }catch(RuntimeException ex){return "unknown";}
    }
    @JavascriptInterface public void scan(String kind,String op){
        if(!validOp(op)||(!"trapped".equals(kind)&&!"dglab".equals(kind)))return;
        main.post(()->beginScan(kind,op));
    }
    @JavascriptInterface public void readBattery(String key,String op){
        if(!validOp(op)||key==null||!key.matches("[a-f0-9]{64}"))return;
        main.post(()->beginRead(key,op));
    }
    @JavascriptInterface public void cancel(String op){
        if(validOp(op))main.post(()->{if(op.equals(operation)){pendingPermissionOp="";stopAll();}});
    }
    private void publish(String state,String message,JSONArray items,Integer battery){
        JSONObject j=new JSONObject();try{
            j.put("op",operation);j.put("state",state);
            if(message!=null)j.put("message",message);
            if(items!=null)j.put("items",items);
            if(battery!=null)j.put("battery",battery);
            else if("done".equals(state))j.put("battery",JSONObject.NULL);
        }catch(JSONException ignored){}
        output=j.toString();
    }
    private void fail(String message){stopOperations();publish("error",message,null,null);}
    private boolean hasPermissions(){
        if(Build.VERSION.SDK_INT>=31)return activity.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)==PackageManager.PERMISSION_GRANTED&&activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)==PackageManager.PERMISSION_GRANTED;
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }
    private BluetoothAdapter adapter(){BluetoothManager m=(BluetoothManager)activity.getSystemService(Context.BLUETOOTH_SERVICE);return m==null?null:m.getAdapter();}
    private String key(String addr){
        try{byte[] bytes=MessageDigest.getInstance("SHA-256").digest((salt+"|"+addr).getBytes(StandardCharsets.UTF_8));StringBuilder s=new StringBuilder();for(byte b:bytes)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}catch(Exception x){return "";}
    }
    private boolean matches(String kind,String name){
        if(name==null)return false;
        String n=name.trim();return "dglab".equals(kind)?"47L121000".equalsIgnoreCase(n):n.toLowerCase(Locale.ROOT).endsWith("cb-trapped");
    }
    private void deadline(Runnable r,long millis){if(timeout!=null)main.removeCallbacks(timeout);timeout=r;main.postDelayed(r,millis);}
    private void beginScan(String kind,String op){
        stopOperations();pendingPermissionOp="";operation=op;results.clear();publish("busy","正在扫描",null,null);
        if(!foreground()){fail("请返回 App 前台再扫描");return;}
        if(!hasPermissions()){
            pendingPermissionOp=op;
            String[] p=Build.VERSION.SDK_INT>=31?new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT}:new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
            try{activity.requestPermissions(p,PERMISSIONS);}
            catch(RuntimeException x){fail("无法请求附近设备权限");}
            return;
        }
        try{
            BluetoothAdapter a=adapter();if(a==null||!a.isEnabled()){fail("请先打开蓝牙");return;}
            scanner=a.getBluetoothLeScanner();if(scanner==null){fail("蓝牙扫描暂不可用");return;}
            final String expected=operation;
            scanning=new ScanCallback(){
                @Override public void onScanResult(int type,ScanResult r){main.post(()->{
                    if(scanning!=this||!expected.equals(operation)||r==null||r.getDevice()==null)return;
                    if(!foreground()){fail("扫描已取消");return;}
                    try{
                        String name=r.getScanRecord()==null?null:r.getScanRecord().getDeviceName();
                        String cached=null;try{cached=r.getDevice().getName();}catch(RuntimeException ignored){}
                        if(!matches(kind,name)&&matches(kind,cached))name=cached;
                        if(!matches(kind,name)||!r.isConnectable())return;
                        String k=key(r.getDevice().getAddress());
                        if(k.isEmpty()||results.size()>=12&&!results.containsKey(k))return;
                        results.put(k,new Candidate(r.getDevice(),k,kind,name.trim(),r.getRssi()));
                    }catch(RuntimeException ignored){}
                });}
                @Override public void onScanFailed(int c){main.post(()->{if(scanning==this)fail("蓝牙扫描失败，请重试");});}
            };
            scanner.startScan(null,new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scanning);
            deadline(()->{if(operation.equals(expected)){stopOperations();JSONArray data=new JSONArray();
                for(Candidate c:results.values()){JSONObject o=new JSONObject();try{o.put("key",c.key);o.put("kind",c.kind);o.put("name",c.name);o.put("rssi",c.rssi);data.put(o);}catch(JSONException ignored){}}
                publish("done",data.length()==0?"未找到支持的设备，请检查设备开机与距离。":null,data,null);
            }},"dglab".equals(kind)?15000:10000);
        }catch(RuntimeException e){fail("扫描暂不可用，请检查蓝牙状态和权限");}
    }
    public void onPermissionsResult(int requestCode){
        if(requestCode!=PERMISSIONS)return;
        main.post(()->{String pending=pendingPermissionOp;pendingPermissionOp="";
            if(!pending.isEmpty()&&pending.equals(operation)){
                fail(hasPermissions()?"权限已开启，请再次扫描":"请允许附近设备权限后重试");
            }
        });
    }
    private void beginRead(String key,String op){
        Candidate c=results.get(key);
        stopOperations();operation=op;publish("busy","正在读取电量",null,null);
        if(!foreground()){fail("请返回 App 前台再读取");return;}
        if(c==null){fail("请重新扫描并选择设备");return;}
        if(!hasPermissions()){fail("请先打开附近设备权限");return;}
        final String expected=operation;
        try{
            gatt=c.device.connectGatt(activity,false,new BluetoothGattCallback(){
                private boolean current(BluetoothGatt g){return gatt==g&&operation.equals(expected);}
                @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){main.post(()->{
                    if(!current(g))return;
                    if(!foreground()){fail("蓝牙操作已取消");return;}
                    if(status!=BluetoothGatt.GATT_SUCCESS||state==BluetoothProfile.STATE_DISCONNECTED){fail("未连接，请退出其他正在连接此设备的 App 后重试");return;}
                    if(state==BluetoothProfile.STATE_CONNECTED){
                        try{if(!g.discoverServices())fail("暂时无法读取电量");}catch(RuntimeException x){fail("暂时无法读取电量");}
                    }
                });}
                @Override public void onServicesDiscovered(BluetoothGatt g,int status){main.post(()->{
                    if(!current(g))return;
                    if(!foreground()){fail("蓝牙操作已取消");return;}
                    if(status!=BluetoothGatt.GATT_SUCCESS){fail("无法读取电量服务");return;}
                    try{
                        BluetoothGattService service=g.getService(SERVICE);
                        batteryField=service==null?null:service.getCharacteristic(LEVEL);
                        // Check only the exact, previously supported public read-only Coyote battery field
                        // when the scanned model matches; never probe any other characteristic.
                        if((batteryField==null||(batteryField.getProperties()&BluetoothGattCharacteristic.PROPERTY_READ)==0)
                                &&"dglab".equals(c.kind)&&matches("dglab",c.name)){
                            BluetoothGattService vendor=g.getService(COYOTE_BATTERY_SERVICE);
                            batteryField=vendor==null?null:vendor.getCharacteristic(COYOTE_BATTERY_LEVEL);
                        }
                        if(batteryField==null||(batteryField.getProperties()&BluetoothGattCharacteristic.PROPERTY_READ)==0){
                            stopOperations();publish("done","已绑定，设备暂未提供标准电量接口",null,null);return;
                        }
                        int protectedRead=BluetoothGattCharacteristic.PERMISSION_READ_ENCRYPTED|BluetoothGattCharacteristic.PERMISSION_READ_ENCRYPTED_MITM;
                        if((batteryField.getPermissions()&protectedRead)!=0){stopOperations();publish("done","设备电量需要额外认证，请使用官方应用",null,null);return;}
                        if(!g.readCharacteristic(batteryField)){fail("暂时无法读取电量");}
                    }catch(RuntimeException x){fail("暂时无法读取电量");}
                });}
                @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic ch,int status){
                    byte[] bytes=ch.getValue();if(bytes!=null)bytes=bytes.clone();received(g,ch,bytes,status);
                }
                @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic ch,byte[] value,int status){
                    received(g,ch,value==null?null:value.clone(),status);
                }
                private void received(BluetoothGatt g,BluetoothGattCharacteristic ch,byte[] data,int status){main.post(()->{
                    if(!current(g)||ch!=batteryField)return;
                    if(!LEVEL.equals(ch.getUuid())&&!("dglab".equals(c.kind)&&COYOTE_BATTERY_LEVEL.equals(ch.getUuid())))return;
                    if(!foreground()){fail("蓝牙操作已取消");return;}
                    if(status!=BluetoothGatt.GATT_SUCCESS||data==null||data.length<1||(data[0]&255)>100){fail("无法读取有效电量");return;}
                    int n=data[0]&255;stopOperations();publish("done","已读取电量",null,n);
                });}
            },BluetoothDevice.TRANSPORT_LE);
            if(gatt==null){fail("设备暂时无法连接");return;}
            deadline(()->{if(operation.equals(expected))fail("设备读取超时，请重试");},18000);
        }catch(RuntimeException ex){fail("设备暂时无法连接");}
    }
    private void stopOperations(){
        if(timeout!=null){main.removeCallbacks(timeout);timeout=null;}
        ScanCallback old=scanning;scanning=null;
        try{if(scanner!=null&&old!=null)scanner.stopScan(old);}catch(RuntimeException ignored){}scanner=null;
        BluetoothGatt oldGatt=gatt;gatt=null;batteryField=null;
        if(oldGatt!=null){try{oldGatt.disconnect();}catch(RuntimeException ignored){}try{oldGatt.close();}catch(RuntimeException ignored){}}
    }
    /** Called by Activity onPause/onDestroy and by explicit cancellation. */
    public void stopAll(){
        stopOperations();results.clear();
        if(!pendingPermissionOp.isEmpty()&&pendingPermissionOp.equals(operation))publish("busy","请授权后重新扫描",null,null);
        else publish("error","蓝牙操作已取消",null,null);
    }
}
