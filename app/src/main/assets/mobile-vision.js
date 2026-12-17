// Photo AI is intentionally disabled in this public build. The APK vendor
// bundle contained an embedded third-party API secret and was removed before
// publication. Re-enable this through a reviewed server-side model service,
// never by shipping credentials or an unreviewed model client in the APK.
export async function analyzePhoto() {
  throw new Error('Анализ фото временно отключён до подключения защищённого AI-сервиса.');
}
