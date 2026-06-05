package com.binggoo.app;

import android.app.Activity;
import android.content.Context;
import android.media.AudioManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;
import android.net.Uri;
import android.util.Log;

import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.C;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

public class PlayerActivity extends Activity {

    private ExoPlayer player;
    private PlayerView playerView;
    private FrameLayout gestureLayer, controlsContainer;
    private ImageView btnPlayPause;
    private TextView tvTitle, tvPosition, tvDuration, tvFeedback, btnBack, btnSubtitle;
    private boolean isSubtitleEnabled = true;
    private SeekBar seekBar;
    private ProgressBar loadingIndicator;

    private String videoUrl = "";
    private String title = "";

    private AudioManager audioManager;
    private float currentBrightness = -1f;

    private Handler uiHandler = new Handler(Looper.getMainLooper());
    private boolean isControlsVisible = false;
    private Runnable hideUI = () -> toggleControls(false);
    private Runnable hideFeedback = () -> tvFeedback.setVisibility(View.GONE);

    private Runnable updateProgressAction = new Runnable() {
        @Override
        public void run() {
            updateProgress();
            if (player != null && player.isPlaying()) {
                uiHandler.postDelayed(this, 1000);
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        
        // immersive mode
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN);
                
        setContentView(R.layout.activity_player);

        videoUrl = getIntent().getStringExtra("url");
        title = getIntent().getStringExtra("title");

        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        initViews();
        setupPlayer();
        setupGestures();

        tvTitle.setText(title);
        btnBack.setOnClickListener(v -> finish());

        toggleControls(true);
    }

    private void initViews() {
        playerView = findViewById(R.id.player_view);
        gestureLayer = findViewById(R.id.gesture_layer);
        controlsContainer = findViewById(R.id.controls_container);
        btnPlayPause = findViewById(R.id.btn_play_pause);
        tvTitle = findViewById(R.id.tv_title);
        tvPosition = findViewById(R.id.tv_position);
        tvDuration = findViewById(R.id.tv_duration);
        seekBar = findViewById(R.id.seek_bar);
        loadingIndicator = findViewById(R.id.loading_indicator);
        tvFeedback = findViewById(R.id.feedback_text);
        btnBack = findViewById(R.id.btn_back);
        btnSubtitle = findViewById(R.id.btn_subtitle);
    }

    private void setupPlayer() {
        boolean isOffline = getIntent().getBooleanExtra("isOffline", false);
        Log.d("PlayerActivity", "Setting up player. isOffline=" + isOffline + ", url=" + videoUrl);

        androidx.media3.datasource.DataSource.Factory dataSourceFactory;
        if (isOffline) {
            dataSourceFactory = new androidx.media3.datasource.DefaultDataSource.Factory(this);
        } else {
            DefaultHttpDataSource.Factory httpDataSourceFactory = new DefaultHttpDataSource.Factory();
            String headersJson = getIntent().getStringExtra("headers");
            if (headersJson != null && !headersJson.isEmpty()) {
                try {
                    JSONObject json = new JSONObject(headersJson);
                    Map<String, String> headers = new HashMap<>();
                    Iterator<String> keys = json.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        headers.put(key, json.getString(key));
                    }
                    httpDataSourceFactory.setDefaultRequestProperties(headers);
                    Log.d("PlayerActivity", "Set request headers: " + headersJson);
                } catch (JSONException e) {
                    Log.e("PlayerActivity", "Failed to parse headers JSON", e);
                }
            }
            dataSourceFactory = httpDataSourceFactory;
        }

        DefaultMediaSourceFactory mediaSourceFactory = new DefaultMediaSourceFactory(dataSourceFactory);
        player = new ExoPlayer.Builder(this).setMediaSourceFactory(mediaSourceFactory).build();
        playerView.setPlayer(player);
        playerView.setUseController(false); // custom netflix UI

        MediaItem.Builder mediaItemBuilder = new MediaItem.Builder()
                .setUri(Uri.parse(videoUrl));

        if (videoUrl != null && videoUrl.contains(".m3u8")) {
            Log.d("PlayerActivity", "Configuring MediaItem MIME type as application/x-mpegURL for HLS content: " + videoUrl);
            mediaItemBuilder.setMimeType("application/x-mpegURL");
        }

        String subtitleUrl = getIntent().getStringExtra("subtitleUrl");
        if (subtitleUrl != null && !subtitleUrl.isEmpty()) {
            Log.d("PlayerActivity", "Configuring subtitle configuration: " + subtitleUrl);
            MediaItem.SubtitleConfiguration subtitleConfig = new MediaItem.SubtitleConfiguration.Builder(Uri.parse(subtitleUrl))
                    .setMimeType(MimeTypes.TEXT_VTT)
                    .setLanguage("ar")
                    .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                    .build();
            mediaItemBuilder.setSubtitleConfigurations(java.util.Collections.singletonList(subtitleConfig));

            btnSubtitle.setVisibility(View.VISIBLE);
            btnSubtitle.setOnClickListener(v -> {
                isSubtitleEnabled = !isSubtitleEnabled;
                if (player != null) {
                    player.setTrackSelectionParameters(
                        player.getTrackSelectionParameters()
                            .buildUpon()
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, !isSubtitleEnabled)
                            .build()
                    );
                    btnSubtitle.setAlpha(isSubtitleEnabled ? 1.0f : 0.4f);
                    showFeedback(isSubtitleEnabled ? "Subtitles ON" : "Subtitles OFF");
                }
            });
        }

        MediaItem mediaItem = mediaItemBuilder.build();
        player.setMediaItem(mediaItem);
        player.prepare();
        player.play();

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_BUFFERING) {
                    loadingIndicator.setVisibility(View.VISIBLE);
                } else {
                    loadingIndicator.setVisibility(View.GONE);
                }
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                btnPlayPause.setImageResource(isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);
                if (isPlaying) {
                    uiHandler.post(updateProgressAction);
                    resetHideTimer();
                } else {
                    uiHandler.removeCallbacks(updateProgressAction);
                    uiHandler.removeCallbacks(hideUI);
                    toggleControls(true);
                }
            }

            @Override
            public void onPlayerError(androidx.media3.common.PlaybackException error) {
                Log.e("PlayerActivity", "ExoPlayer playback error occurred: " + error.getMessage(), error);
                Log.e("PlayerActivity", "Error code: " + error.errorCode + " (" + error.getErrorCodeName() + ")");
                if (error.getCause() != null) {
                    Log.e("PlayerActivity", "Error cause details: ", error.getCause());
                }
                loadingIndicator.setVisibility(View.GONE);
                tvFeedback.setText("Playback Error: " + error.getErrorCodeName());
                tvFeedback.setVisibility(View.VISIBLE);
                uiHandler.removeCallbacks(hideFeedback);
                uiHandler.postDelayed(hideFeedback, 4000);
            }
        });

        btnPlayPause.setOnClickListener(v -> {
            if (player.isPlaying()) player.pause();
            else player.play();
        });

        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) {
                if (fromUser) {
                    tvPosition.setText(formatTime(progress));
                }
            }
            @Override
            public void onStartTrackingTouch(SeekBar seekBar) {
                uiHandler.removeCallbacks(hideUI);
            }
            @Override
            public void onStopTrackingTouch(SeekBar seekBar) {
                if (player != null) {
                    player.seekTo(seekBar.getProgress());
                }
                resetHideTimer();
            }
        });
    }

    private void setupGestures() {
        GestureDetector gestureDetector = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            private boolean isSeeking = false;
            private boolean isVolume = false;
            private boolean isBrightness = false;
            private long seekStartPosition = 0;
            private int startVolume = 0;
            private float startBrightness = 0;

            @Override
            public boolean onDown(MotionEvent e) {
                isSeeking = false;
                isVolume = false;
                isBrightness = false;
                if (player != null) seekStartPosition = player.getCurrentPosition();
                startVolume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
                
                Window window = getWindow();
                startBrightness = window.getAttributes().screenBrightness;
                if(startBrightness < 0) {
                    try {
                        startBrightness = Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS) / 255.0f;
                    } catch (Exception ex) { startBrightness = 0.5f; }
                }
                return true;
            }

            @Override
            public boolean onSingleTapConfirmed(MotionEvent e) {
                toggleControls(!isControlsVisible);
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                if (player == null) return true;
                int screenWidth = getResources().getDisplayMetrics().widthPixels;
                if (e.getX() > screenWidth / 2f) {
                    // Forward 10s
                    player.seekTo(Math.min(player.getCurrentPosition() + 10000, player.getDuration()));
                    showFeedback("+10s");
                } else {
                    // Rewind 10s
                    player.seekTo(Math.max(player.getCurrentPosition() - 10000, 0));
                    showFeedback("-10s");
                }
                return true;
            }

            @Override
            public boolean onScroll(MotionEvent e1, MotionEvent e2, float distanceX, float distanceY) {
                if (e1 == null || e2 == null) return false;
                
                float deltaX = e2.getX() - e1.getX();
                float deltaY = e2.getY() - e1.getY();

                // Determine gesture type
                if (!isSeeking && !isVolume && !isBrightness) {
                    if (Math.abs(deltaX) > Math.abs(deltaY)) {
                        isSeeking = true;
                    } else {
                        if (e1.getX() > getResources().getDisplayMetrics().widthPixels / 2f) {
                            isVolume = true;
                        } else {
                            isBrightness = true;
                        }
                    }
                }

                if (isSeeking && player != null) {
                    // Seek based on X movement
                    long diff = (long) (deltaX * 30); // scale
                    long newPos = Math.max(0, Math.min(player.getDuration(), seekStartPosition + diff));
                    player.seekTo(newPos);
                    showFeedback(formatTime(newPos));
                } else if (isVolume) {
                    // Volume based on Y movement
                    int maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                    float diff = -deltaY / 300f; 
                    int newVol = Math.max(0, Math.min(maxVol, startVolume + (int)(diff * maxVol)));
                    audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, newVol, 0);
                    showFeedback("VOL " + (int)((newVol / (float)maxVol) * 100) + "%");
                } else if (isBrightness) {
                    // Brightness based on Y movement
                    float diff = -deltaY / 300f;
                    float newBright = Math.max(0.01f, Math.min(1.0f, startBrightness + diff));
                    WindowManager.LayoutParams lp = getWindow().getAttributes();
                    lp.screenBrightness = newBright;
                    getWindow().setAttributes(lp);
                    showFeedback("¤ " + (int)(newBright * 100) + "%");
                }
                return true;
            }
        });

        gestureLayer.setOnTouchListener((v, event) -> {
            gestureDetector.onTouchEvent(event);
            return true;
        });
    }

    private void showFeedback(String text) {
        tvFeedback.setText(text);
        tvFeedback.setVisibility(View.VISIBLE);
        uiHandler.removeCallbacks(hideFeedback);
        uiHandler.postDelayed(hideFeedback, 1000);
    }

    private void toggleControls(boolean show) {
        isControlsVisible = show;
        controlsContainer.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show) {
            updateProgress();
            resetHideTimer();
        }
    }

    private void resetHideTimer() {
        uiHandler.removeCallbacks(hideUI);
        uiHandler.postDelayed(hideUI, 4000);
    }

    private void updateProgress() {
        if (player == null) return;
        long pos = player.getCurrentPosition();
        long dur = player.getDuration();
        
        tvPosition.setText(formatTime(pos));
        if (dur > 0) {
            tvDuration.setText(formatTime(dur));
            seekBar.setMax((int) dur);
            seekBar.setProgress((int) pos);
        }
    }

    private String formatTime(long ms) {
        if (ms <= 0) return "00:00";
        int secs = (int) (ms / 1000);
        int mins = secs / 60;
        secs %= 60;
        int hours = mins / 60;
        mins %= 60;
        if (hours > 0) return String.format("%02d:%02d:%02d", hours, mins, secs);
        return String.format("%02d:%02d", mins, secs);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (player != null) {
            player.release();
            player = null;
        }
        uiHandler.removeCallbacksAndMessages(null);
    }
}
