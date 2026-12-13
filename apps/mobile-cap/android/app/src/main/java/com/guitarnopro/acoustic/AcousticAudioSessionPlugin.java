package com.guitarnopro.acoustic;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AcousticAudioSession")
public class AcousticAudioSessionPlugin extends Plugin {

    @PluginMethod
    public void prepareAcousticPlayAlong(PluginCall call) {
        AudioManager audioManager =
                (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        String route = "default";

        if (audioManager != null) {
            audioManager.setMode(AudioManager.MODE_NORMAL);
            boolean hasExternalOutput = hasWiredOrBluetoothOutput(audioManager);
            if (!hasExternalOutput) {
                audioManager.setSpeakerphoneOn(true);
                route = "speaker";
            } else {
                audioManager.setSpeakerphoneOn(false);
                route = "external";
            }
        }

        JSObject ret = new JSObject();
        ret.put("route", route);
        call.resolve(ret);
    }

    @PluginMethod
    public void teardownAudioSession(PluginCall call) {
        AudioManager audioManager =
                (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (audioManager != null) {
            audioManager.setSpeakerphoneOn(false);
            audioManager.setMode(AudioManager.MODE_NORMAL);
        }
        call.resolve();
    }

    private boolean hasWiredOrBluetoothOutput(AudioManager audioManager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            AudioDeviceInfo[] devices = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
            for (AudioDeviceInfo dev : devices) {
                int type = dev.getType();
                if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET
                        || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                        || type == AudioDeviceInfo.TYPE_USB_HEADSET
                        || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) {
                    return true;
                }
            }
        }
        return false;
    }
}
