package br.com.protecextintores.nativo

import android.os.Bundle
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.provider.Settings
import android.content.Intent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.luminance
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import java.io.File

class MainActivity : ComponentActivity() {
    private val vm: AppVm by viewModels()
    private var unlocked by mutableStateOf(false)
    private var authenticationPending = false
    private var prompted = false
    private val deviceUnlock = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        authenticationPending = false
        unlocked = result.resultCode == Activity.RESULT_OK
    }

    private fun unlockApp() {
        val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (!keyguard.isDeviceSecure) {
            startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
            return
        }
        @Suppress("DEPRECATION")
        val prompt = keyguard.createConfirmDeviceCredentialIntent("Desbloquear painel", "Confirme o bloqueio de tela do aparelho para continuar.")
        if (prompt != null) {
            authenticationPending = true
            deviceUnlock.launch(prompt)
        }
    }

    private val capture = registerForActivityResult(ActivityResultContracts.CaptureVideo()) { ok ->
        if (ok) vm.videoCaptured() else vm.videoCancelled()
    }

    private val pick = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) vm.videoPicked(uri)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        Store.init(applicationContext)
        enableEdgeToEdge()
        setContent {
            ProtecTheme(vm.themeMode) {
                val light = MaterialTheme.colorScheme.background.luminance() > .5f
                SideEffect {
                    WindowCompat.getInsetsController(window, window.decorView).apply {
                        isAppearanceLightStatusBars = light
                        isAppearanceLightNavigationBars = light
                    }
                }
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    if (unlocked) {
                        AppRoot(vm, onRecord = { key -> record(key) }, onPick = { key -> pickVideo(key) })
                    } else {
                        Column(modifier = Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                            Text("Desbloqueie o painel com o bloqueio de tela deste aparelho.")
                            Button(onClick = { unlockApp() }) { Text("Desbloquear") }
                        }
                    }
                }
            }
        }
    }

    override fun onStop() {
        super.onStop()
        if (!authenticationPending) { unlocked = false; prompted = false }
    }

    override fun onResume() {
        super.onResume()
        if (!unlocked && !authenticationPending && !prompted) {
            prompted = true
            unlockApp()
        }
    }

    private fun record(key: String) {
        val dir = File(cacheDir, "videos").apply { mkdirs() }
        val file = File(dir, "cap-" + System.currentTimeMillis() + ".mp4")
        vm.beginVideo(key, file)
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        capture.launch(uri)
    }

    private fun pickVideo(key: String) {
        vm.beginVideo(key, null)
        pick.launch("video/*")
    }
}
