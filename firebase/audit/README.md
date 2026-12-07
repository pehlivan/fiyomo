# FIYOMO — Sahte eşleşme (matches) denetim aracı

Canlı Firestore'un bir **kopyasını** yerel Firebase Emulator'e yükler ve her `matches` kaydını
7 güvenlik kriterine göre inceler. Kayıtları **KESİN SAHTE / ŞÜPHELİ / TEMİZ** olarak raporlar.
Hiçbir kaydı silmez veya değiştirmez.

## Güvenlik garantileri

| Garanti | Nasıl sağlanıyor |
|---|---|
| Canlı Firebase'e bağlanmaz | Bağlantı `@firebase/rules-unit-testing` ile kurulur; bu kütüphane yalnızca Emulator'e bağlanabilir. `run-audit.mjs`, `FIRESTORE_EMULATOR_HOST` yerel adres değilse (127.0.0.1 / localhost / ::1) hiçbir bağlantı kurmadan durur. |
| Gerçek projeye yönelemez | Proje kimliği `demo-` ile başlamazsa durur. Firebase `demo-` projelerini hiçbir zaman gerçek bir projeye bağlamaz. |
| Kimlik bilgisi kullanmaz | `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_TOKEN`, `FIREBASE_SERVICE_ACCOUNT` tanımlıysa durur; başlatıcı bunları alt sürece hiç aktarmaz. Servis hesabı anahtarı **gerekmez**. |
| Veri değiştirmez | `matchAudit.js` yalnızca `getDoc / getDocs / collection / doc` import eder. Test: denetim öncesi/sonrası veritabanı bayt düzeyinde aynı; `audit/` kaynak kodunda yazma API'si olmadığı statik olarak denetlenir. |
| Export klasörünü değiştirmez | Emulator `--export-on-exit` **olmadan** başlatılır; bellek kopyası kapanınca atılır. Prova testinde export dosyalarının hash'i öncesi/sonrası aynı. |
| Kişisel veri sızmaz | Export yalnızca `audit/data/` (git dışı) altında veya proje klasörünün tamamen dışında kabul edilir — kök klasör Vercel ile yayınlandığı için. Raporlar `audit/reports/` (git dışı) altına yazılır. |
| Anahtar sızmaz | Başlatıcı, proje klasöründe servis hesabı anahtarı (JSON) bulursa Emulator'ü başlatmaz. `.gitignore` anahtar dosya kalıplarını dışlar. |

## Kriterler ve sınıflandırma

| Kriter | Kontrol | İhlal olursa |
|---|---|---|
| K1 | Tam 2 katılımcı, geçerli ve farklı uid'ler | **KESİN** |
| K2 | `participantUids[0] == hostUid` | **KESİN** |
| K3 | Belge kimliği `inviteId + "_" + katılımcı` | **KESİN** |
| K4 | `movieDates/{inviteId}` var ve `ownerUid == hostUid` | **KESİN** |
| K5 | `movieDates/{inviteId}/interests/{katılımcı}` var, `status == "accepted"` | **KESİN** |
| K6 | Yalnızca izinli 9 alan, `status == "matched"`, film/sinema/tarih ilanla aynı, `createdAt` geçerli ve gelecekte değil | ŞÜPHELİ |
| K7 | `participantNames[1]` ilgi kaydındaki `displayName` ile aynı | ŞÜPHELİ |

- **KESİN SAHTE:** Uygulamanın kendi akışıyla (index.html) oluşamaz — doğrudan API ile sahte oluşturulmuş
  ya da sonradan kurcalanmış. (Not: eski kurallar ilan sahibinin ilanı, kullanıcının da kabul edilmiş ilgi
  kaydını API ile silmesine izin veriyordu. Arayüzde bu yollar yok; yine de K4/K5 "kayıt yok" bulgularında
  bu olasılık raporda belirtilir.)
- **ŞÜPHELİ:** Meşru bir eşleşme olabilir, ama içerik ilanla/ilgi kaydıyla tutarsız. İnsan incelemesi gerekir.

Rapor ayrıca **hedef alınan kullanıcıları** (kesin sahte kayıtlardaki host olmayan katılımcılar) ve
**sahte kayıt oluşturan hesapları** listeler.

## Prova (canlı veri olmadan, şimdi çalıştırılabilir)

Sentetik veriyle tüm akışı dener. Canlıya erişmez, maliyeti yoktur.

```powershell
cd firebase
npm run audit:demo-export
npm run audit -- audit/data/demo-export/firestore_export
```

Beklenen: `KESİN SAHTE: 2, ŞÜPHELİ: 1, TEMİZ: 1`.

## Gerçek denetim — ⚠️ yalnızca onaydan sonra

> Aşağıdaki 3–6. adımlar **canlı veriye erişir** (salt okunur export). Proje sahibinin açık onayı olmadan
> çalıştırılmaz.

**Önkoşullar**
- Proje **Blaze** planında olmalı (yönetilen export faturalandırma gerektirir).
- [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) (`gcloud`) kurulu olmalı.
- Hesabınızda `Cloud Datastore Import Export Admin` (veya Owner) rolü olmalı.
- Önerilen: Faz 2a kuralları **önce** yayınlanmış olmalı (taramadan sonra yeni sahte kayıt oluşmasın).

**1. Giriş — kendi kullanıcı hesabınızla (servis anahtarı yok)**
```powershell
gcloud auth login
gcloud config set project fiyomo-a2c45
```

**2. Veritabanı konumunu öğrenin** (bucket aynı konumda olmalı)
```powershell
gcloud firestore databases describe --database="(default)" --format="value(locationId)"
```

**3. Geçici, herkese kapalı bir bucket oluşturun** (`<KONUM>` = 2. adımın çıktısı)
```powershell
gcloud storage buckets create gs://fiyomo-a2c45-audit-tmp --location=<KONUM> --uniform-bucket-level-access --public-access-prevention
```

**4. Yalnızca gereken koleksiyonları dışa aktarın** (veritabanında hiçbir şeyi değiştirmez)
```powershell
gcloud firestore export gs://fiyomo-a2c45-audit-tmp/audit-20261207 --collection-ids=matches,movieDates,interests
```
`users` ve `publicProfiles` (e-posta, yaş vb.) bilerek dışarıda bırakılır. `interests` alt koleksiyonları
koleksiyon kimliğiyle dahil olur.

**5. İndirin — yalnızca `audit/data/` altına**
```powershell
gcloud storage cp -r gs://fiyomo-a2c45-audit-tmp/audit-20261207 audit/data/
```
İsteğe bağlı, kopyayı salt okunur yapın: `attrib +R audit\data\audit-20261207\* /S`

**6. Denetleyin**
```powershell
npm run audit -- audit/data/audit-20261207
```
Klasörün **kendisini** verin (içinde `audit-20261207.overall_export_metadata` olmalı).

**7. İnceleyin:** `audit/reports/matches-audit-<tarih>.md`. Silme kararı ayrı bir onay adımıdır;
araç hiçbir şeyi silmez.

**8. Temizlik** (inceleme bitince)
- Bucket: `gcloud storage rm -r gs://fiyomo-a2c45-audit-tmp` (yalnızca 3. adımda oluşturulan geçici bucket)
- Yerel: `audit/data/audit-20261207` ve `audit/reports/` klasörlerini silin.

## Maliyet (Firebase / Google Cloud)

| Kalem | Ücret | Pilot ölçeğinde beklenen |
|---|---|---|
| Emulator, bu araç, prova | Ücretsiz (yerel) | 0 |
| Firestore export | Dışa aktarılan **her belge için 1 okuma** olarak faturalanır | Birkaç yüz–birkaç bin belge: ücretsiz günlük okuma kotası (50.000) civarında; aşsa bile 100.000 okuma yaklaşık 0,03–0,06 USD (bölgeye göre) |
| Cloud Storage (bucket) | GB-ay başına depolama | Export büyük olasılıkla birkaç MB: sentin çok altı. Temizlikte silinir |
| İndirme (internet çıkışı) | GB başına çıkış ücreti | Birkaç MB: ihmal edilebilir |
| `gcloud` CLI | Ücretsiz | 0 |

Rakamlar yaklaşıktır; güncel fiyatlar için Firebase/Google Cloud fiyatlandırma sayfasına bakın.
Export bir **Blaze** özelliğidir; Spark (ücretsiz) planda çalışmaz.

## Sorun giderme

- **"Emulator'de hiç veri yok"** — Import başarısız olmuş olabilir. Klasörün kendisini verdiğinizden emin
  olun. `--collection-ids` ile alınmış export Emulator'e yüklenmezse, filtresiz export gerekebilir — bu
  `users` ve `publicProfiles` verisini de içerir; önce birlikte karar verin.
- **Proje kimliği:** Gerçek export `fiyomo-a2c45` kimliğini taşır, Emulator `demo-fiyomo` ile çalışır.
  Farklı kimlikle alınmış bir Emulator export'u ile yapılan provada veri sorunsuz yüklendi; gerçek
  `gcloud` export'u ile ilk çalıştırmada sayımlar (`matches=…, movieDates=…`) konsoldaki sayılarla
  karşılaştırılmalıdır.
- **Port 8080 dolu** — Başka bir Emulator çalışıyorsa kapatın.
- **Java hatası** — Java 21+ gerekir (`java -version`).
