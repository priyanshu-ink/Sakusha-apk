package com.priyanshuraj.sakusha;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.UserRecoverableAuthException;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Task;

@CapacitorPlugin(name = "NativeGoogleAuth")
public class GoogleAuthPlugin extends Plugin {
    private static final String DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private GoogleSignInClient mGoogleSignInClient;

    private GoogleSignInClient getClient() {
        if (mGoogleSignInClient == null) {
            GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                .requestEmail()
                .requestScopes(new Scope(DRIVE_SCOPE))
                .build();
            mGoogleSignInClient = GoogleSignIn.getClient(getActivity(), gso);
        }
        return mGoogleSignInClient;
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Intent signInIntent = getClient().getSignInIntent();
        startActivityForResult(call, signInIntent, "handleSignInResult");
    }

    @ActivityCallback
    private void handleSignInResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Sign-in cancelled");
            return;
        }
        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
        try {
            GoogleSignInAccount account = task.getResult(ApiException.class);
            if (account == null || account.getAccount() == null) {
                call.reject("No Google account returned");
                return;
            }
            new Thread(() -> {
                try {
                    String scopes = "oauth2:openid email profile " + DRIVE_SCOPE;
                    String accessToken = GoogleAuthUtil.getToken(getContext(), account.getAccount(), scopes);
                    JSObject ret = new JSObject();
                    ret.put("accessToken", accessToken);
                    ret.put("id", account.getId() != null ? account.getId() : "");
                    ret.put("name", account.getDisplayName() != null ? account.getDisplayName() : "");
                    ret.put("email", account.getEmail() != null ? account.getEmail() : "");
                    ret.put("photoUrl", account.getPhotoUrl() != null ? account.getPhotoUrl().toString() : "");
                    call.resolve(ret);
                } catch (UserRecoverableAuthException e) {
                    call.reject("Permission needed: " + e.getMessage());
                } catch (Exception e) {
                    call.reject("Token error: " + e.getMessage());
                }
            }).start();
        } catch (ApiException e) {
            call.reject("Google Sign-In failed (code " + e.getStatusCode() + ")");
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        getClient().signOut().addOnCompleteListener(task -> call.resolve());
    }
}
