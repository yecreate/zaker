package io.github.yecreate.zaker

import android.app.Activity
import android.os.CancellationSignal
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/**
 * Signing in with Google, through the phone's own list of accounts. Zaker only gets the answer for the
 * one that was chosen. Google knows the app by its name and its signing key: see cloud/README.md.
 */
class Google(private val activity: Activity, private val diary: Diary) {
    private var asking: CancellationSignal? = null

    /** Each question ends the one before it. answer gets a token, or why there is none. Only on the main thread. */
    fun ask(client: String, nonce: String, answer: (token: String?, problem: String?) -> Unit) {
        asking?.cancel()
        val mine = CancellationSignal().also { asking = it }
        val option = GetSignInWithGoogleOption.Builder(client).setNonce(nonce).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        CredentialManager.create(activity).getCredentialAsync(activity, request, mine, { activity.runOnUiThread(it) },
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(result: GetCredentialResponse) {
                    if (mine.isCanceled) return
                    val token = try { GoogleIdTokenCredential.createFrom(result.credential.data).idToken } catch (_: Exception) { null }
                    answer(token, if (token == null) "unknown" else null)
                }

                override fun onError(e: GetCredentialException) {
                    if (mine.isCanceled) return
                    // A number in front, such as [16], is a fault that Google reports as if someone cancelled.
                    val cancelled = e is GetCredentialCancellationException && e.errorMessage?.startsWith("[") != true
                    if (!cancelled) diary.note("Google sign-in: ${e.javaClass.simpleName} ${e.errorMessage ?: ""}")
                    answer(null, if (cancelled) "cancelled" else "unknown")
                }
            })
    }
}
