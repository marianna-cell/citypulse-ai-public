package app.citypulse.ai;

import android.app.Activity;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/* JADX INFO: loaded from: classes.dex */
public final class TripTools implements LocationListener {
    private static final String APP_ORIGIN = "https://appassets.androidplatform.net/";
    static final int GPS = 56;
    static final int MICROPHONE = 57;
    private static final Locale RUSSIAN = Locale.forLanguageTag("ru-RU");
    private final Activity activity;
    private boolean closed;
    private boolean finding;
    private long lastLevel;
    private final LocationManager manager;
    private String phrase;
    private SpeechRecognizer recognizer;
    private TextToSpeech speaker;
    private long speechCounter;
    private String speechId;
    private String speechPurpose;
    private final WebView view;
    private boolean voiceReady;
    private boolean waitingForMicrophone;
    private final Handler timer = new Handler(Looper.getMainLooper());
    private final Runnable timeout = new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda8
        @Override // java.lang.Runnable
        public final void run() {
            this.f$0.m6lambda$new$0$appcitypulseaiTripTools();
        }
    };
    private final Runnable recognitionTimeout = new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda9
        @Override // java.lang.Runnable
        public final void run() {
            this.f$0.m7lambda$new$1$appcitypulseaiTripTools();
        }
    };

    /* JADX INFO: renamed from: lambda$new$0$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m6lambda$new$0$appcitypulseaiTripTools() {
        finishLocation(null, "Местоположение пока недоступно. Укажите точку или город вручную.");
    }

    /* JADX INFO: renamed from: lambda$new$1$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m7lambda$new$1$appcitypulseaiTripTools() {
        finishRecognition(value("error", "Не удалось расслышать. Попробуй ещё раз."));
    }

    TripTools(Activity activity, WebView webView) {
        this.activity = activity;
        this.view = webView;
        this.manager = (LocationManager) activity.getSystemService("location");
    }

    /* JADX INFO: Access modifiers changed from: private */
    public boolean trusted() {
        return (this.closed || this.view.getUrl() == null || !this.view.getUrl().startsWith(APP_ORIGIN)) ? false : true;
    }

    private boolean has(String str) {
        return this.activity.checkSelfPermission(str) == 0;
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void event(String str, JSONObject jSONObject) {
        if (trusted()) {
            this.view.evaluateJavascript("window.dispatchEvent(new CustomEvent(" + JSONObject.quote(str) + ",{detail:" + jSONObject.toString() + "}))", null);
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public JSONObject value(String str, String str2) {
        JSONObject jSONObject = new JSONObject();
        try {
            jSONObject.put(str, str2);
        } catch (JSONException e) {
        }
        return jSONObject;
    }

    @JavascriptInterface
    public void locate() {
        this.activity.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda5
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m5lambda$locate$2$appcitypulseaiTripTools();
            }
        });
    }

    /* JADX INFO: renamed from: lambda$locate$2$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m5lambda$locate$2$appcitypulseaiTripTools() {
        if (!trusted() || this.finding) {
            return;
        }
        this.finding = true;
        if (!has("android.permission.ACCESS_COARSE_LOCATION")) {
            this.activity.requestPermissions(new String[]{"android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION"}, GPS);
        } else {
            locateNow();
        }
    }

    void permissionsReturned() {
        if (this.finding) {
            if (!has("android.permission.ACCESS_COARSE_LOCATION")) {
                finishLocation(null, "Доступ к местоположению не разрешён. Выберите город или точку вручную.");
            } else {
                locateNow();
            }
        }
    }

    private void locateNow() {
        if (this.manager == null) {
            finishLocation(null, "Устройство не предоставляет местоположение.");
            return;
        }
        String[] strArr = {"gps", "network"};
        Location location = null;
        boolean z = false;
        for (int i = 0; i < 2; i++) {
            String str = strArr[i];
            if (!str.equals("gps") || has("android.permission.ACCESS_FINE_LOCATION")) {
                try {
                    if (this.manager.isProviderEnabled(str)) {
                        Location lastKnownLocation = this.manager.getLastKnownLocation(str);
                        if (lastKnownLocation != null && SystemClock.elapsedRealtimeNanos() - lastKnownLocation.getElapsedRealtimeNanos() < 60000000000L && (location == null || lastKnownLocation.getAccuracy() < location.getAccuracy())) {
                            location = lastKnownLocation;
                        }
                        this.manager.requestLocationUpdates(str, 0L, 0.0f, this, Looper.getMainLooper());
                        z = true;
                    }
                } catch (IllegalArgumentException e) {
                } catch (SecurityException e2) {
                }
            }
        }
        if (location == null) {
            if (!z) {
                finishLocation(null, "Включите геолокацию или выберите город вручную.");
                return;
            } else {
                this.timer.postDelayed(this.timeout, 14000L);
                return;
            }
        }
        finishLocation(location, null);
    }

    @Override // android.location.LocationListener
    public void onLocationChanged(Location location) {
        finishLocation(location, null);
    }

    @Override // android.location.LocationListener
    public void onProviderEnabled(String str) {
    }

    @Override // android.location.LocationListener
    public void onProviderDisabled(String str) {
    }

    @Override // android.location.LocationListener
    public void onStatusChanged(String str, int i, Bundle bundle) {
    }

    private void finishLocation(Location location, String str) {
        if (this.finding) {
            this.finding = false;
            this.timer.removeCallbacks(this.timeout);
            if (this.manager != null) {
                this.manager.removeUpdates(this);
            }
            if (location == null) {
                event("citypulse-location", value("error", str));
                return;
            }
            JSONObject jSONObject = new JSONObject();
            try {
                jSONObject.put("lat", location.getLatitude());
                jSONObject.put("lon", location.getLongitude());
                jSONObject.put("accuracy", location.getAccuracy());
            } catch (JSONException e) {
            }
            event("citypulse-location", jSONObject);
        }
    }

    @JavascriptInterface
    public void listen() {
        this.activity.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda7
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m4lambda$listen$3$appcitypulseaiTripTools();
            }
        });
    }

    /* JADX INFO: renamed from: lambda$listen$3$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m4lambda$listen$3$appcitypulseaiTripTools() {
        if (!trusted() || this.recognizer != null || this.waitingForMicrophone) {
            return;
        }
        quiet();
        if (has("android.permission.RECORD_AUDIO")) {
            startRecognition();
            return;
        }
        this.waitingForMicrophone = true;
        event("citypulse-speech", value("phase", "permission"));
        this.activity.requestPermissions(new String[]{"android.permission.RECORD_AUDIO"}, MICROPHONE);
    }

    void microphonePermissionReturned() {
        if (this.waitingForMicrophone) {
            this.waitingForMicrophone = false;
            if (trusted()) {
                if (!has("android.permission.RECORD_AUDIO")) {
                    event("citypulse-speech", value("error", "Микрофон недоступен. Разреши доступ в настройках или напиши вопрос."));
                } else {
                    startRecognition();
                }
            }
        }
    }

    private void startRecognition() {
        try {
            if (SpeechRecognizer.isRecognitionAvailable(this.activity)) {
                this.recognizer = SpeechRecognizer.createSpeechRecognizer(this.activity);
            } else if (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this.activity)) {
                this.recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this.activity);
            } else {
                event("citypulse-speech", value("error", "На телефоне нет сервиса распознавания речи. Напиши вопрос."));
                return;
            }
            final SpeechRecognizer speechRecognizer = this.recognizer;
            this.lastLevel = 0L;
            this.recognizer.setRecognitionListener(new RecognitionListener() { // from class: app.citypulse.ai.TripTools.1
                private boolean active() {
                    return TripTools.this.recognizer == speechRecognizer && TripTools.this.trusted();
                }

                @Override // android.speech.RecognitionListener
                public void onReadyForSpeech(Bundle bundle) {
                    if (active()) {
                        TripTools.this.event("citypulse-speech", TripTools.this.value("phase", "listening"));
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onBeginningOfSpeech() {
                    if (active()) {
                        TripTools.this.event("citypulse-speech", TripTools.this.value("phase", "listening"));
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onRmsChanged(float f) {
                    long jElapsedRealtime = SystemClock.elapsedRealtime();
                    if (active() && Float.isFinite(f) && jElapsedRealtime - TripTools.this.lastLevel >= 70) {
                        TripTools.this.lastLevel = jElapsedRealtime;
                        JSONObject jSONObject = new JSONObject();
                        try {
                            jSONObject.put("level", Math.max(0.0f, Math.min(1.0f, (f + 3.0f) / 12.0f)));
                        } catch (JSONException e) {
                        }
                        TripTools.this.event("citypulse-speech", jSONObject);
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onBufferReceived(byte[] bArr) {
                }

                @Override // android.speech.RecognitionListener
                public void onEndOfSpeech() {
                    if (active()) {
                        TripTools.this.event("citypulse-speech", TripTools.this.value("phase", "processing"));
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onError(int i) {
                    if (active()) {
                        TripTools.this.finishRecognition(TripTools.this.value("error", TripTools.recognitionError(i)));
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onResults(Bundle bundle) {
                    if (active()) {
                        String strFirstPhrase = TripTools.firstPhrase(bundle);
                        TripTools.this.finishRecognition(strFirstPhrase.isEmpty() ? TripTools.this.value("error", "Не удалось расслышать. Попробуй ещё раз.") : TripTools.this.value("text", strFirstPhrase));
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onPartialResults(Bundle bundle) {
                    if (active()) {
                        String strFirstPhrase = TripTools.firstPhrase(bundle);
                        if (!strFirstPhrase.isEmpty()) {
                            TripTools.this.event("citypulse-speech", TripTools.this.value("partial", strFirstPhrase));
                        }
                    }
                }

                @Override // android.speech.RecognitionListener
                public void onEvent(int i, Bundle bundle) {
                }
            });
            Intent intentPutExtra = new Intent("android.speech.action.RECOGNIZE_SPEECH").putExtra("android.speech.extra.LANGUAGE_MODEL", "free_form").putExtra("android.speech.extra.LANGUAGE", RUSSIAN.toLanguageTag()).putExtra("android.speech.extra.PARTIAL_RESULTS", true).putExtra("android.speech.extra.MAX_RESULTS", 1);
            this.timer.postDelayed(this.recognitionTimeout, 18000L);
            this.recognizer.startListening(intentPutExtra);
        } catch (RuntimeException e) {
            finishRecognition(value("error", "Распознавание речи сейчас недоступно. Напиши вопрос."));
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public static String firstPhrase(Bundle bundle) {
        ArrayList<String> stringArrayList = bundle == null ? null : bundle.getStringArrayList("results_recognition");
        if (stringArrayList == null || stringArrayList.isEmpty() || stringArrayList.get(0) == null) {
            return "";
        }
        String strTrim = stringArrayList.get(0).trim();
        return strTrim.substring(0, Math.min(strTrim.length(), 160));
    }

    /* JADX INFO: Access modifiers changed from: private */
    public static String recognitionError(int i) {
        switch (i) {
            case 1:
            case 2:
                return "Сервису распознавания нужно соединение с интернетом. Можно написать вопрос.";
            case 3:
            case 4:
            case 5:
            case 8:
            case 10:
            case 11:
            default:
                return "Распознавание речи сейчас недоступно. Напиши вопрос.";
            case 6:
            case 7:
                return "Не удалось расслышать. Попробуй ещё раз.";
            case 9:
                return "Разреши доступ к микрофону или напиши вопрос.";
            case 12:
            case 13:
                return "Русское распознавание недоступно на этом телефоне. Напиши вопрос.";
        }
    }

    @JavascriptInterface
    public void stopListening() {
        this.activity.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda1
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m11lambda$stopListening$4$appcitypulseaiTripTools();
            }
        });
    }

    /* JADX INFO: renamed from: lambda$stopListening$4$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m11lambda$stopListening$4$appcitypulseaiTripTools() {
        if (!trusted() || this.recognizer == null) {
            return;
        }
        event("citypulse-speech", value("phase", "processing"));
        try {
            this.recognizer.stopListening();
        } catch (RuntimeException e) {
            finishRecognition(value("error", "Не удалось завершить запись."));
        }
    }

    @JavascriptInterface
    public void cancelListening() {
        this.activity.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda3
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m3lambda$cancelListening$5$appcitypulseaiTripTools();
            }
        });
    }

    /* JADX INFO: renamed from: lambda$cancelListening$5$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m3lambda$cancelListening$5$appcitypulseaiTripTools() {
        if (trusted()) {
            finishRecognition(null);
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void finishRecognition(JSONObject jSONObject) {
        this.timer.removeCallbacks(this.recognitionTimeout);
        this.waitingForMicrophone = false;
        SpeechRecognizer speechRecognizer = this.recognizer;
        this.recognizer = null;
        if (speechRecognizer != null) {
            if (jSONObject == null) {
                speechRecognizer.cancel();
            }
            speechRecognizer.destroy();
        }
        if (jSONObject != null) {
            event("citypulse-speech", jSONObject);
        }
    }

    @JavascriptInterface
    public void speak(final String str, final String str2) {
        if (str == null) {
            return;
        }
        this.activity.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda2
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m10lambda$speak$8$appcitypulseaiTripTools(str, str2);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$speak$8$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m10lambda$speak$8$appcitypulseaiTripTools(String str, String str2) {
        if (trusted()) {
            this.phrase = str.substring(0, Math.min(str.length(), 500));
            this.speechPurpose = "hello".equals(str2) ? "hello" : "reply";
            long j = this.speechCounter + 1;
            this.speechCounter = j;
            this.speechId = Long.toString(j);
            if (this.speaker != null) {
                if (this.voiceReady) {
                    pronounce();
                    return;
                }
                return;
            }
            this.speaker = new TextToSpeech(this.activity, new TextToSpeech.OnInitListener() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda0
                @Override // android.speech.tts.TextToSpeech.OnInitListener
                public final void onInit(int i) {
                    this.f$0.m9lambda$speak$7$appcitypulseaiTripTools(i);
                }
            });
        }
    }

    /* JADX INFO: renamed from: lambda$speak$7$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m9lambda$speak$7$appcitypulseaiTripTools(final int i) {
        this.timer.post(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda4
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m8lambda$speak$6$appcitypulseaiTripTools(i);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$speak$6$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m8lambda$speak$6$appcitypulseaiTripTools(int i) {
        if (this.closed || this.speaker == null) {
            return;
        }
        this.voiceReady = (i == 0 ? this.speaker.setLanguage(RUSSIAN) : -1) >= 0;
        if (this.voiceReady) {
            this.speaker.setSpeechRate(0.94f);
            this.speaker.setPitch(1.02f);
            this.speaker.setAudioAttributes(new AudioAttributes.Builder().setUsage(16).setContentType(1).build());
            preferInstalledVoice();
            this.speaker.setOnUtteranceProgressListener(new AnonymousClass2());
            pronounce();
            return;
        }
        this.speaker.shutdown();
        this.speaker = null;
        speechStatus(this.speechId, "На устройстве недоступен русский синтез речи.");
    }

    /* JADX INFO: renamed from: app.citypulse.ai.TripTools$2, reason: invalid class name */
    class AnonymousClass2 extends UtteranceProgressListener {
        AnonymousClass2() {
        }

        @Override // android.speech.tts.UtteranceProgressListener
        public void onStart(final String str) {
            TripTools.this.timer.post(new Runnable() { // from class: app.citypulse.ai.TripTools$2$$ExternalSyntheticLambda0
                @Override // java.lang.Runnable
                public final void run() {
                    this.f$0.m15lambda$onStart$0$appcitypulseaiTripTools$2(str);
                }
            });
        }

        /* JADX INFO: renamed from: lambda$onStart$0$app-citypulse-ai-TripTools$2, reason: not valid java name */
        /* synthetic */ void m15lambda$onStart$0$appcitypulseaiTripTools$2(String str) {
            if (str.equals(TripTools.this.speechId)) {
                TripTools.this.event("citypulse-tts", TripTools.this.value("phase", "speaking"));
            }
        }

        /* JADX INFO: renamed from: lambda$onDone$1$app-citypulse-ai-TripTools$2, reason: not valid java name */
        /* synthetic */ void m13lambda$onDone$1$appcitypulseaiTripTools$2(String str) {
            TripTools.this.speechStatus(str, null);
        }

        @Override // android.speech.tts.UtteranceProgressListener
        public void onDone(final String str) {
            TripTools.this.timer.post(new Runnable() { // from class: app.citypulse.ai.TripTools$2$$ExternalSyntheticLambda2
                @Override // java.lang.Runnable
                public final void run() {
                    this.f$0.m13lambda$onDone$1$appcitypulseaiTripTools$2(str);
                }
            });
        }

        /* JADX INFO: renamed from: lambda$onError$2$app-citypulse-ai-TripTools$2, reason: not valid java name */
        /* synthetic */ void m14lambda$onError$2$appcitypulseaiTripTools$2(String str) {
            TripTools.this.speechStatus(str, "Android не смог озвучить ответ.");
        }

        @Override // android.speech.tts.UtteranceProgressListener
        public void onError(final String str) {
            TripTools.this.timer.post(new Runnable() { // from class: app.citypulse.ai.TripTools$2$$ExternalSyntheticLambda1
                @Override // java.lang.Runnable
                public final void run() {
                    this.f$0.m14lambda$onError$2$appcitypulseaiTripTools$2(str);
                }
            });
        }
    }

    private void preferInstalledVoice() {
        Set<Voice> voices = this.speaker.getVoices();
        if (voices == null) {
            return;
        }
        Voice voice = this.speaker.getVoice();
        Voice voice2 = voice;
        for (Voice voice3 : voices) {
            Set<String> features = voice3.getFeatures();
            if (RUSSIAN.getLanguage().equals(voice3.getLocale().getLanguage()) && !voice3.isNetworkConnectionRequired() && (features == null || !features.contains("notInstalled"))) {
                if (voice2 == null || voice2.isNetworkConnectionRequired() || voice3.getQuality() > voice2.getQuality()) {
                    voice2 = voice3;
                }
            }
        }
        if (voice2 == null || voice2.equals(voice)) {
            return;
        }
        this.speaker.setVoice(voice2);
    }

    private void pronounce() {
        if (this.speechId != null && this.speaker.speak(this.phrase, 0, null, this.speechId) == -1) {
            speechStatus(this.speechId, "Android не смог озвучить ответ.");
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void speechStatus(String str, String str2) {
        if (!trusted() || str == null || !str.equals(this.speechId)) {
            return;
        }
        this.speechId = null;
        JSONObject jSONObjectValue = value("id", this.speechPurpose);
        try {
            if (str2 == null) {
                jSONObjectValue.put("done", true);
            } else {
                jSONObjectValue.put("error", str2);
            }
        } catch (JSONException e) {
        }
        event("citypulse-tts", jSONObjectValue);
    }

    @JavascriptInterface
    public void stopSpeech() {
        this.activity.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.TripTools$$ExternalSyntheticLambda6
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m12lambda$stopSpeech$9$appcitypulseaiTripTools();
            }
        });
    }

    /* JADX INFO: renamed from: lambda$stopSpeech$9$app-citypulse-ai-TripTools, reason: not valid java name */
    /* synthetic */ void m12lambda$stopSpeech$9$appcitypulseaiTripTools() {
        if (trusted()) {
            quiet();
        }
    }

    private void quiet() {
        this.speechId = null;
        if (this.speaker == null || !this.voiceReady) {
            return;
        }
        this.speaker.stop();
    }

    void pause() {
        if (this.recognizer != null) {
            finishRecognition(value("error", "Запись остановлена."));
        }
        quiet();
    }

    void close() {
        this.closed = true;
        finishRecognition(null);
        this.timer.removeCallbacksAndMessages(null);
        if (this.manager != null && this.finding) {
            this.manager.removeUpdates(this);
        }
        if (this.speaker != null) {
            this.speaker.stop();
            this.speaker.shutdown();
        }
    }
}
