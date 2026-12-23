package com.hopstop.bunnyjam;

import android.content.SharedPreferences;
import android.util.Base64;
import androidx.annotation.NonNull;
import com.android.billingclient.api.*;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Collections;
import java.util.List;
import org.json.JSONObject;

/** Google Play non-consumable. The Play license public key must be supplied at build time. */
@CapacitorPlugin(name = "NoAdsBilling")
public class NoAdsBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private static final String PRODUCT = "hopstop_no_ads_lifetime";
    private static final String PREFS = "hopstop_play_billing";
    private BillingClient billing;
    private PluginCall pendingPurchase;
    private boolean connecting;
    private final java.util.concurrent.atomic.AtomicLong restoreSequence = new java.util.concurrent.atomic.AtomicLong();
    private final java.util.concurrent.atomic.AtomicLong purchaseRevision = new java.util.concurrent.atomic.AtomicLong();
    private final java.util.ArrayList<Runnable> connectQueue = new java.util.ArrayList<>();
    private final java.util.ArrayList<java.util.function.Consumer<String>> errorQueue = new java.util.ArrayList<>();

    @Override public void load() {
        billing = BillingClient.newBuilder(getContext()).setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection().build();
    }

    private String publicKey() { return getContext().getString(R.string.play_billing_public_key).trim(); }
    private boolean configured() { return publicKey().length() > 100; }
    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, 0); }

    private boolean validReceipt(String json, String signature) {
        if (!configured() || json == null || signature == null) return false;
        try {
            JSONObject data = new JSONObject(json);
            if (!PRODUCT.equals(data.optString("productId")) ||
                !getContext().getPackageName().equals(data.optString("packageName")) ||
                data.optInt("purchaseState", -1) != 0) return false;
            byte[] keyBytes = Base64.decode(publicKey(), Base64.DEFAULT);
            java.security.PublicKey key = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(keyBytes));
            Signature verifier = Signature.getInstance("SHA1withRSA");
            verifier.initVerify(key);
            verifier.update(json.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(Base64.decode(signature, Base64.DEFAULT));
        } catch (Exception error) { return false; }
    }

    private boolean cachedOwned() {
        return validReceipt(prefs().getString("json", null), prefs().getString("signature", null));
    }
    private void saveReceipt(Purchase purchase) {
        prefs().edit().putString("json", purchase.getOriginalJson()).putString("signature", purchase.getSignature()).apply();
    }
    private void clearReceipt() { prefs().edit().remove("json").remove("signature").apply(); }
    private JSObject status(boolean owned, boolean pending, String state) {
        JSObject result = new JSObject();
        result.put("owned", owned); result.put("pending", pending); result.put("state", state);
        result.put("configured", configured());
        return result;
    }
    private void notifyStatus(boolean owned, boolean pending, String state) {
        notifyListeners("purchaseChanged", status(owned, pending, state));
    }

    private void connect(Runnable success, java.util.function.Consumer<String> failure) {
        if (!configured()) { failure.accept("billing_not_configured"); return; }
        if (billing.isReady()) { success.run(); return; }
        connectQueue.add(success); errorQueue.add(failure);
        if (connecting) return;
        connecting = true;
        billing.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(@NonNull BillingResult result) {
                connecting = false;
                java.util.ArrayList<Runnable> ready = new java.util.ArrayList<>(connectQueue);
                java.util.ArrayList<java.util.function.Consumer<String>> failed = new java.util.ArrayList<>(errorQueue);
                connectQueue.clear(); errorQueue.clear();
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) for (Runnable r : ready) r.run();
                else for (java.util.function.Consumer<String> f : failed) f.accept("billing_unavailable");
            }
            @Override public void onBillingServiceDisconnected() {
                connecting = false;
                java.util.ArrayList<java.util.function.Consumer<String>> failed = new java.util.ArrayList<>(errorQueue);
                connectQueue.clear(); errorQueue.clear();
                for (java.util.function.Consumer<String> f : failed) f.accept("billing_unavailable");
            }
        });
    }

    /** Deliver only valid PURCHASED receipts; acknowledge non-consumables before reporting success. */
    private void process(Purchase purchase, boolean fromPurchaseUpdate, java.util.function.BooleanSupplier current, java.util.function.Consumer<JSObject> done) {
        if (!current.getAsBoolean()) { done.accept(status(cachedOwned(), false, "cached")); return; }
        if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            done.accept(status(cachedOwned(), true, "pending")); return;
        }
        if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED ||
            !purchase.getProducts().contains(PRODUCT) || !validReceipt(purchase.getOriginalJson(), purchase.getSignature())) {
            done.accept(status(cachedOwned(), false, "verification_failed")); return;
        }
        if (purchase.isAcknowledged()) {
            if (fromPurchaseUpdate) purchaseRevision.incrementAndGet();
            saveReceipt(purchase); done.accept(status(true, false, "owned")); return;
        }
        billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.getPurchaseToken()).build(), result -> {
            if (!current.getAsBoolean()) { done.accept(status(cachedOwned(), false, "cached")); return; }
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                if (fromPurchaseUpdate) purchaseRevision.incrementAndGet();
                saveReceipt(purchase); done.accept(status(true, false, "owned"));
            } else done.accept(status(cachedOwned(), false, "acknowledgement_failed"));
        });
    }

    @PluginMethod public void getCached(PluginCall call) {
        call.resolve(status(cachedOwned(), false, "cached"));
    }

    @PluginMethod public void restore(PluginCall call) {
        long sequence = restoreSequence.incrementAndGet();
        long revision = purchaseRevision.get();
        java.util.function.BooleanSupplier current = () -> sequence == restoreSequence.get() && revision == purchaseRevision.get();
        connect(() -> billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (result, purchases) -> {
            if (!current.getAsBoolean()) { call.resolve(status(cachedOwned(), false, "cached")); return; }
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) { call.resolve(status(cachedOwned(), false, "billing_unavailable")); return; }
            for (Purchase p : purchases) {
                if (p.getProducts().contains(PRODUCT)) {
                    process(p, false, current, data -> { if (current.getAsBoolean()) notifyListeners("purchaseChanged", data); call.resolve(data); }); return;
                }
            }
            clearReceipt();
            JSObject data = status(false, false, "not_owned");
            notifyListeners("purchaseChanged", data); call.resolve(data);
        }), error -> call.resolve(status(cachedOwned(), false, error)));
    }

    private void queryProduct(java.util.function.Consumer<ProductDetails> success, java.util.function.Consumer<String> failure) {
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT).setProductType(BillingClient.ProductType.INAPP).build();
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(product)).build(), (result, details) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || details.getProductDetailsList().isEmpty()) { failure.accept("product_unavailable"); return; }
            success.accept(details.getProductDetailsList().get(0));
        });
    }

    @PluginMethod public void getOffer(PluginCall call) {
        connect(() -> queryProduct(details -> {
            List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
            if (offers == null || offers.isEmpty()) { call.resolve(status(cachedOwned(), false, "product_unavailable")); return; }
            JSObject data = status(cachedOwned(), false, "available");
            data.put("price", offers.get(0).getFormattedPrice()); call.resolve(data);
        }, error -> call.resolve(status(cachedOwned(), false, error))), error -> call.resolve(status(cachedOwned(), false, error)));
    }

    @PluginMethod public void purchase(PluginCall call) {
        if (pendingPurchase != null) { call.reject("purchase_in_progress"); return; }
        pendingPurchase = call;
        connect(() -> queryProduct(details -> {
            List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
            if (offers == null || offers.isEmpty()) { pendingPurchase = null; call.resolve(status(cachedOwned(), false, "product_unavailable")); return; }
            BillingFlowParams.ProductDetailsParams item = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details).setOfferToken(offers.get(0).getOfferToken()).build();
            getActivity().runOnUiThread(() -> {
                BillingResult result = billing.launchBillingFlow(getActivity(), BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(item)).build());
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) { pendingPurchase = null; call.resolve(status(cachedOwned(), false, "billing_unavailable")); }
            });
        }, error -> { pendingPurchase = null; call.resolve(status(cachedOwned(), false, error)); }), error -> { pendingPurchase = null; call.resolve(status(cachedOwned(), false, error)); });
    }

    @Override public void onPurchasesUpdated(@NonNull BillingResult result, List<Purchase> purchases) {
        purchaseRevision.incrementAndGet();
        PluginCall call = pendingPurchase; pendingPurchase = null;
        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) if (p.getProducts().contains(PRODUCT)) {
                process(p, true, () -> true, data -> { notifyListeners("purchaseChanged", data); if (call != null) call.resolve(data); }); return;
            }
        }
        JSObject data = status(cachedOwned(), false, result.getResponseCode() == BillingClient.BillingResponseCode.USER_CANCELED ? "cancelled" : "billing_unavailable");
        if (call != null) call.resolve(data);
    }

    @Override protected void handleOnDestroy() { if (billing != null) billing.endConnection(); super.handleOnDestroy(); }
}
