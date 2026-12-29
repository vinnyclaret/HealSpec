package org.healspec.synthetic;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONObject;

public class CheckoutActivity extends Activity {
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        boolean drift = "DRIFT_UI".equals(getIntent().getStringExtra("healspecScenario"));
        int port = getIntent().getIntExtra("healspecQuotePort", 0);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int inset = (int) (20 * getResources().getDisplayMetrics().density);
        content.setPadding(inset, inset, inset, inset);

        TextView title = new TextView(this);
        title.setText("Synthetic mobile checkout");
        title.setContentDescription("checkout-title");
        title.setTextSize(24);
        content.addView(title);

        Button quote = new Button(this);
        quote.setText("Calculate premium");
        quote.setContentDescription(drift ? "quote-calculate" : "quote-submit");
        content.addView(quote);

        TextView result = new TextView(this);
        result.setContentDescription("quote-result");
        content.addView(result);
        quote.setOnClickListener(button -> new Thread(() -> loadQuote(port, result)).start());
        setContentView(content);
    }

    private void loadQuote(int port, TextView result) {
        String text = "Quote unavailable";
        if (port >= 1 && port <= 65535) {
            HttpURLConnection connection = null;
            try {
                URL url = new URL("http://10.0.2.2:" + port + "/api/quote?basePremium=10000&discountPercent=15");
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(4000);
                connection.setReadTimeout(4000);
                connection.setInstanceFollowRedirects(false);
                if (connection.getResponseCode() == 200) {
                    try (BufferedReader reader = new BufferedReader(
                            new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                        JSONObject quote = new JSONObject(reader.readLine());
                        text = String.format(Locale.ROOT, "INR %.2f", quote.getDouble("netPremium"));
                    }
                }
            } catch (Exception ignored) {
                // The fixture shows a stable message on transport or quote format failures.
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        String message = text;
        runOnUiThread(() -> result.setText(message));
    }
}
