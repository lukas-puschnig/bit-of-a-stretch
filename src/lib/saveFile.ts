import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/**
 * Hands a text file to the user. The browser downloads it; Android's web view
 * ignores downloads, so the app writes it to its cache and opens the share
 * sheet, from which it can go to Files, Drive, a chat or mail.
 * Resolves to false when the user closed the share sheet without choosing.
 */
export async function saveTextFile(name: string, text: string, type: string): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([text], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    // Revoking at once can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    return true
  }
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })
  try {
    await Share.share({ title: name, files: [uri] })
    return true
  } catch (error) {
    // Closing the share sheet rejects with "Share canceled".
    if (String(error).toLowerCase().includes('cancel')) return false
    throw error
  }
}
