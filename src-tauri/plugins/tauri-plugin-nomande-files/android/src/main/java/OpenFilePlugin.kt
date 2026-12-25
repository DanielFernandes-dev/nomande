package com.nomande.files

import android.app.Activity
import android.content.Intent
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class OpenPdfArgs {
    lateinit var relativePath: String
}

// Abre um PDF copiado para o armazenamento privado do app via FileProvider,
// concedendo permissão temporária de leitura ao app visualizador do sistema.
@TauriPlugin
class OpenFilePlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun openPdf(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(OpenPdfArgs::class.java)
            val relative = args.relativePath.replace('\\', '/')
            val segments = relative.split('/')
            if (segments.size != 5 || segments[0] != "users" || segments[2] != "chats") {
                throw IllegalArgumentException("Caminho de anexo inválido.")
            }
            val safeSegment = Regex("^[A-Za-z0-9_-]+$")
            if (!safeSegment.matches(segments[1]) || !safeSegment.matches(segments[3])) {
                throw IllegalArgumentException("Caminho de anexo inválido.")
            }
            val file = segments[4]
            if (!file.startsWith("att_") || !file.endsWith(".pdf") ||
                !safeSegment.matches(file.removeSuffix(".pdf"))
            ) {
                throw IllegalArgumentException("Arquivo de anexo inválido.")
            }

            val root = File(activity.filesDir, "nomande").canonicalFile
            val target = File(root, relative).canonicalFile
            if (!target.path.startsWith(root.path + File.separator) || !target.isFile) {
                throw IllegalArgumentException("Arquivo não encontrado.")
            }

            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                target
            )
            val view = Intent(Intent.ACTION_VIEW, uri).apply {
                type = "application/pdf"
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val chooser = Intent.createChooser(view, "Abrir PDF")
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.applicationContext.startActivity(chooser)
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message)
        }
    }
}
