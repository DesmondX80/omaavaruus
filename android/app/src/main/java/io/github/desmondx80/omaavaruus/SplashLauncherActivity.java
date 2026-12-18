package io.github.desmondx80.omaavaruus;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.widget.ImageView;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Pehmeä käynnistys: kuvake kasvaa ja häivyttyy esiin mustan näytön keskelle.
 *
 * Kirjaston oma splash-näkymä korvataan samannäköisellä (sama kuva, sama keskitys), jota
 * animoidaan heti alusta. Chrome avataan vasta, kun animaatio on valmis, ja Chrome näyttää
 * saman kuvan sivun latautuessa, joten siirtymä ei hyppää.
 */
public class SplashLauncherActivity extends LauncherActivity {
    private static final long ICON_DELAY_MS = 60;
    private static final long ICON_DURATION_MS = 520;
    private static final float ICON_START_SCALE = 0.78f;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean ownSplashShown;
    private long iconAnimationEndsAt;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (isFinishing()) return;

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.splash_icon);
        icon.setScaleType(ImageView.ScaleType.CENTER);
        icon.setBackgroundColor(getColor(R.color.splash_background));
        icon.setAlpha(0f);
        icon.setScaleX(ICON_START_SCALE);
        icon.setScaleY(ICON_START_SCALE);
        super.setContentView(icon);
        ownSplashShown = true;

        iconAnimationEndsAt = SystemClock.uptimeMillis() + ICON_DELAY_MS + ICON_DURATION_MS;
        icon.animate()
                .alpha(1f)
                .scaleX(1f)
                .scaleY(1f)
                .setStartDelay(ICON_DELAY_MS)
                .setDuration(ICON_DURATION_MS)
                .setInterpolator(new DecelerateInterpolator(2f))
                .start();
    }

    /** Kirjaston splash-näkymä on sama kuin omamme, joten pidetään animoitu näkymä. */
    @Override
    public void setContentView(View view) {
        if (ownSplashShown) return;
        super.setContentView(view);
    }

    /** Kirjasto avaa Chromen tästä signaalista: odotetaan, että kuvake on valmis. */
    @Override
    public void onEnterAnimationComplete() {
        long remaining = iconAnimationEndsAt - SystemClock.uptimeMillis();
        if (remaining <= 0) {
            super.onEnterAnimationComplete();
            return;
        }
        handler.postDelayed(() -> {
            if (!isDestroyed()) super.onEnterAnimationComplete();
        }, remaining);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
