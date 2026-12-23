# Mealio

[Tarif defterini aç](https://tutkuayavefe.github.io/Mealio/)

İlk girişte e-postanı ve seçtiğin şifreyi yaz. “İlk kez mi giriş yapıyorsun?” bölümüne kişisel etkinleştirme kodunu gir. Sonraki girişlerde yalnızca e-posta ve şifre yeterli.

Yemek eklerken malzemeyi yazıp Enter ile seçebilirsin. İsteğe bağlı fotoğraf (JPEG, PNG, WebP, en fazla 5 MB) ve hazırlama notu ekle. Evde bulunan malzemeleri seçtiğinde yalnızca tamamını karşılayabildiğin kayıtlı yemekler gelir. Seçim yoksa tüm tarifler görünür. İkinci cihazın değişiklikleri sekmeye dönüşte veya yaklaşık bir dakika içinde görünür.

## Development

Serve the root with `python3 -m http.server 4173 --bind 127.0.0.1`. Run `node --test tests.mjs`. For isolated IndexedDB development, blank both public settings in a private local copy of src/cloud-config.js. Browser data is never uploaded automatically.

## Deployment

GitHub Pages serves the repository root from the `main` branch. The public browser key is scoped by database policies. Never commit activation codes, addresses or server secrets. On an empty Supabase project apply mealio.sql once. Provision the two private slots with email and SHA-256 digests of independent random 128-bit hex codes via the server only. Deploy activate.ts as mealio-activate with its built-in enrollment check and set the allowed origin. The first verified login binds the user's UUID to the household. Photos are private, with time-limited signed URLs. The service role stays in the Edge runtime.
