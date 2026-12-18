package com.krunalsales.counter;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.content.Context;
import android.os.Build;
import android.print.*;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.*;
import java.net.*;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;

@CapacitorPlugin(name="Thermal", permissions={
    @Permission(alias="paired",strings={Manifest.permission.BLUETOOTH_CONNECT})
})
@SuppressLint("MissingPermission")
public class ThermalPlugin extends Plugin {
    private final AtomicBoolean busy = new AtomicBoolean();
    private final ScheduledExecutorService pool = Executors.newScheduledThreadPool(2);
    private final AtomicReference<Closeable> active = new AtomicReference<>();

    private boolean allowed() {
        return Build.VERSION.SDK_INT < 31 || getPermissionState("paired")==PermissionState.GRANTED;
    }
    private BluetoothAdapter adapter() {
        return getContext().getSystemService(BluetoothManager.class).getAdapter();
    }
    private void status(PluginCall c,String value) {
        JSObject reply = new JSObject();
        reply.put("status",value);
        c.resolve(reply);
    }
    @PluginMethod public void devices(PluginCall c) {
        if (!allowed()) {requestPermissionForAlias("paired",c,"afterPermission");return;}
        afterPermission(c);
    }
    @PermissionCallback private void afterPermission(PluginCall c) {
        try {
            if (!allowed() || adapter()==null || !adapter().isEnabled()) {c.reject("PERMISSION");return;}
            JSArray devices=new JSArray();
            for (BluetoothDevice d:adapter().getBondedDevices()) {
                JSObject item=new JSObject();
                item.put("name",d.getName());item.put("address",d.getAddress());devices.put(item);
            }
            JSObject reply=new JSObject();reply.put("devices",devices);c.resolve(reply);
        } catch(Exception e) {c.reject("PERMISSION");}
    }
    @PluginMethod public void system(PluginCall c) {
        getActivity().runOnUiThread(()->{
            try {
                PrintManager manager=(PrintManager)getActivity().getSystemService(Context.PRINT_SERVICE);
                String name="Krunal Sales";
                manager.print(name,getBridge().getWebView().createPrintDocumentAdapter(name),new PrintAttributes.Builder().build());
                status(c,"DIALOG");
            } catch(Exception e) {status(c,"FAILED");}
        });
    }
    private void closeActive() {
        Closeable target=active.getAndSet(null);
        if(target!=null)try{target.close();}catch(IOException ignored){}
    }
    @PluginMethod public void send(PluginCall c) {
        boolean bt=Boolean.TRUE.equals(c.getBoolean("bt"));
        if(bt && !allowed()){status(c,"PERMISSION");return;}
        if(!busy.compareAndSet(false,true)){status(c,"BUSY");return;}
        pool.execute(()->{
            String host=c.getString("host",""),payload=c.getString("data");
            boolean started=false;
            String result;
            AtomicBoolean timedOut=new AtomicBoolean();
            ScheduledFuture<?> timer=pool.schedule(()->{
                timedOut.set(true);closeActive();
            },payload==null?7:40,TimeUnit.SECONDS);
            try {
                OutputStream output;
                if(bt){
                    BluetoothDevice d=adapter().getRemoteDevice(host);
                    if(d.getBondState()!=BluetoothDevice.BOND_BONDED)throw new IOException();
                    BluetoothSocket s=d.createRfcommSocketToServiceRecord(UUID.fromString("00001101-0000-1000-8000-00805F9B34FB"));
                    active.set(s);s.connect();output=s.getOutputStream();
                } else {
                    if(!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"))throw new IOException();
                    InetAddress addr=InetAddress.getByName(host);
                    if(!addr.isSiteLocalAddress())throw new IOException();
                    Socket s=new Socket();active.set(s);
                    s.connect(new InetSocketAddress(addr,9100),6000);output=s.getOutputStream();
                }
                if(payload==null)result="CONNECTED";
                else {
                    byte[] data=Base64.decode(payload,Base64.DEFAULT);
                    if(data.length>1200000||data.length<10||timedOut.get())throw new IOException();
                    started=true;
                    int block=bt?512:4096;
                    for(int i=0;i<data.length;i+=block){
                        output.write(data,i,Math.min(block,data.length-i));
                        if(bt) Thread.sleep(10);
                    }
                    output.flush();
                    Thread.sleep(bt?400:160);
                    result=timedOut.get()?"UNCERTAIN":"SENT";
                }
            } catch(Exception e) {result=started?"UNCERTAIN":"UNREACHABLE";}
            finally {timer.cancel(false);closeActive();busy.set(false);}
            status(c,result);
        });
    }
    @Override protected void handleOnDestroy(){closeActive();pool.shutdownNow();}
}
