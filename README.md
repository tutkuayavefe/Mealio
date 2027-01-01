# Mealio

[Tarif defterini aç](https://tutkuayavefe.github.io/Mealio/)

İlk girişte e-postanı ve seçtiğin şifreyi yaz. “İlk kez mi giriş yapıyorsun?” bölümüne kişisel etkinleştirme kodunu gir. Sonraki girişlerde yalnızca e-posta ve şifre yeterli.

Yemek eklerken malzemeyi yazıp Enter ile seçebilirsin. İsteğe bağlı fotoğraf (JPEG, PNG, WebP, en fazla 5 MB) ve hazırlama notu ekle. Evde bulunan malzemelerden en az birini seçtiğinde eşleşen tarifler gelir. Tamamı hazır olan tarifler önce, diğerleri eşleşme oranına göre sıralanır; eksik malzemeler tarif kartlarında gösterilir. Seçim yoksa tüm tarifler görünür. İstersen yalnızca tamamen hazır tarifleri de filtreleyebilirsin. Tariflerimiz kategorisi mevcut paylaşılan arşivdir. Denemek İstediklerim kategorisi yalnızca iki hane üyesine açıktır; misafirler özel tarifleri, fotoğraflarını veya yalnızca özel tariflerde kullanılan malzemeleri göremez. Bir tarifi Tariflerimiz kategorisine taşıyarak paylaşabilirsin. Misafir olarak giriş yapan ziyaretçiler paylaşılan tarifleri ve fotoğraflarını okuyabilir, ancak hiçbir değişiklik yapamaz. İkinci cihazın değişiklikleri sekmeye dönüşte veya yaklaşık bir dakika içinde görünür.

## Development

Serve the root with `python3 -m http.server 4173 --bind 127.0.0.1`. Run `node --test tests.mjs`. For isolated IndexedDB development, blank both public settings in a private local copy of src/cloud-config.js. Browser data is never uploaded automatically.

## Deployment

GitHub Pages serves the repository root from the `main` branch. The public browser key is scoped by database policies. Never commit activation codes, addresses or server secrets. On an empty Supabase project apply mealio.sql once. Provision the two private slots with email and SHA-256 digests of independent random 128-bit hex codes via the server only. Deploy activate.ts as mealio-activate with its built-in enrollment check and set the allowed origin. The first verified login binds the user's UUID to the household. Photos are stored privately, with time-limited signed URLs. After applying guest-access.sql, explicitly enable guest sharing for the intended household in mealio_guest.shared_households (server only). Apply recipe-categories.sql after guest-access.sql before deploying the category UI. Imported JPEG covers may be stored in an RLS-protected inline field; normal user uploads continue in the private bucket. Only photos currently referenced by archive recipes may be read by guests; never grant guest write privileges. The guest endpoint returns only the shared recipe fields, not account/membership data. The service role stays in the Edge runtime.


## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | HTML5, CSS3 (responsive Grid and Flexbox), vanilla JavaScript (ES modules) |
| Client integration | Supabase JavaScript SDK (`@supabase/supabase-js` 2.57.4), loaded via esm.sh |
| Database and API | PostgreSQL on Supabase, SQL migrations, Row Level Security (RLS), database RPC functions |
| Authentication and media | Supabase Auth, private Supabase Storage with signed URLs |
| Backend | TypeScript, Deno and Supabase Edge Functions |
| Local data | IndexedDB for isolated local development |
| Testing and development | Node.js built-in test runner (`node:test`), Python 3 HTTP server |
| Hosting | GitHub Pages (static deployment from `main`) |
