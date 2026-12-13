package com.nomande.share

import android.app.Activity
import android.content.Intent
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class ShareTextArgs {
    lateinit var text: String
    var title: String? = null
}

// Abre o chooser do Android com texto puro. O conteúdo já chega como Markdown
// cru; este plugin não renderiza nem persiste nada.
@TauriPlugin
class SharePlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun shareText(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(ShareTextArgs::class.java)
            val subject = args.title?.takeIf { it.isNotBlank() }

            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, args.text)
                if (subject != null) putExtra(Intent.EXTRA_SUBJECT, subject)
            }

            val chooser = Intent.createChooser(
                send,
                subject ?: "Compartilhar notas"
            )
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.applicationContext.startActivity(chooser)
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message)
        }
    }
}
