package com.nomande.files

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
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
            // users/<uid>/chats/<chatId>/attachments/att_<id>.pdf
            if (segments.size != 6 || segments[0] != "users" || segments[2] != "chats" ||
                segments[4] != "attachments"
            ) {
                throw IllegalArgumentException("Caminho de anexo inválido.")
            }
            val safeSegment = Regex("^[A-Za-z0-9_-]+$")
            if (!safeSegment.matches(segments[1]) || !safeSegment.matches(segments[3])) {
                throw IllegalArgumentException("Caminho de anexo inválido.")
            }
            val file = segments[5]
            if (file.length <= 8 || !file.startsWith("att_") ||
                !file.endsWith(".pdf", ignoreCase = true) ||
                !safeSegment.matches(file.drop(4).dropLast(4))
            ) {
                throw IllegalArgumentException("Arquivo de anexo inválido.")
            }

            // Mesma raiz de appLocalDataDir() no JS (/data/user/0/<package>/nomande).
            val root = File(activity.dataDir, "nomande").canonicalFile
            val target = File(root, relative).canonicalFile
            if (!target.path.startsWith(root.path + File.separator) || !target.isFile) {
                throw IllegalArgumentException("Arquivo não encontrado.")
            }

            val uri = try {
                FileProvider.getUriForFile(
                    activity,
                    "${activity.packageName}.fileprovider",
                    target
                )
            } catch (error: Exception) {
                throw IllegalStateException("Não foi possível preparar o arquivo para abertura.", error)
            }
            // ACTION_VIEW não deve exigir CATEGORY_OPENABLE (categoria de GET_CONTENT):
            // visualizadores de PDF declaram CATEGORY_DEFAULT, e a categoria extra
            // faz o chooser do Android mostrar "Nenhum app pode realizar esta ação".
            // setDataAndType() preserva o URI e o MIME juntos: atribuir `type` depois do
            // construtor chama Intent.setType(), que limpa mData (data = null) e faz o
            // Google Drive abortar com "extractFileInfo: Null intent data" (R8).
            val view = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/pdf")
                addCategory(Intent.CATEGORY_DEFAULT)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                clipData = ClipData.newUri(activity.contentResolver, "PDF", uri)
            }
            // Preferência do usuário: abrir diretamente no Google Drive quando disponível;
            // se não houver visualizador do Drive, cair no chooser do sistema.
            // Não consultar o PackageManager antes de lançar: com targetSdk >= 30 a package
            // visibility do Android oculta outros apps das consultas sem <queries> no manifest,
            // mas startActivity com pacote explícito continua funcionando.
            val drive = Intent(view).setPackage("com.google.android.apps.docs")
            val launched = try {
                activity.startActivity(drive)
                true
            } catch (error: ActivityNotFoundException) {
                false
            }
            if (!launched) {
                val chooser = Intent.createChooser(view, "Escolha um aplicativo para abrir o documento")
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                try {
                    activity.startActivity(chooser)
                } catch (error: ActivityNotFoundException) {
                    throw IllegalStateException("Não foi encontrado um aplicativo para abrir este PDF.", error)
                }
            }
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Não foi possível abrir o PDF.")
        }
    }
}
