# Hayatım

Kişisel yaşam uygulamam: günlük (yaptıklarım / yapmak istediklerim), listeler (film, kitap, yer) ve zamanla daha fazlası.

Telefonda ana ekrana eklenebilir (PWA). Hesap sistemiyle her kişi yalnızca kendi kayıtlarını görür.

## Nasıl çalışıyor?

- **Görünüm:** düz HTML, CSS ve JavaScript (derleme gerekmez). GitHub Pages üzerinden ücretsiz yayınlanır.
- **Hesaplar ve kayıtlar:** [Supabase](https://supabase.com) (ücretsiz plan). Veritabanı kurulumu `supabase/kurulum.sql` dosyasında.
- **Bağlantı bilgileri:** `config.js`

## Dosyalar

| Dosya | Ne işe yarar |
| --- | --- |
| `index.html` | Sayfanın iskeleti |
| `style.css` | Renkler ve görünüm |
| `app.js` | Uygulamanın çalışma mantığı |
| `config.js` | Supabase bağlantı bilgileri |
| `supabase/kurulum.sql` | Veritabanı tabloları ve güvenlik kuralları |
| `manifest.webmanifest`, `sw.js`, `icons/` | Telefona uygulama gibi eklenebilmesi için |
| `vendor/supabase.js` | Supabase kütüphanesi (v2.120.1) |
