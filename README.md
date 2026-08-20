# Fresh ↔ Expired Domain Manager V2

Konsep database:

- **Fresh Domain**: data dari tabel pertama.
- **Expired Domain**: data dari tabel kedua.
- **Kaki Domain**: maksimal **3 Expired Domain → 1 Fresh Domain**.
- Keyword Fresh dan Expired harus sama (case-insensitive).
- Satu Expired Domain hanya boleh dipakai oleh satu Fresh Domain.

## Tab Fresh Domain
Kolom:
Date | Keyword | Current SV | Domain | Index | Rank | Status | Kaki

Import massal:
Date | Keyword | Current SV | Domain | Index | Rank | Status

## Tab Expired Domain
Kolom:
IP | Date | Keyword | AMP | Domain | Index | Rank | Status | Date Ranked | Terhubung Ke

Import massal:
IP | Date | Keyword | AMP | Domain | Index | Rank | Status | Date Ranked

## Tab Kaki Domain 3 → 1

Contoh:

Fresh:
- Keyword: YAMAHATOTO
- Domain: fresh-yamahatoto.com

Expired:
1. expired-a.com — keyword YAMAHATOTO
2. expired-b.com — keyword YAMAHATOTO
3. expired-c.com — keyword YAMAHATOTO

Hasil:
fresh-yamahatoto.com
├── expired-a.com
├── expired-b.com
└── expired-c.com

Tombol **Auto Pasang** memilih Expired Domain:
1. keyword sama,
2. status ACTIVE,
3. belum dipakai Fresh Domain lain,
4. INDEX diprioritaskan,
5. rank yang lebih kecil diprioritaskan.

## Upgrade dari V1

Jika V1 sudah memakai tabel `seo_records`, data Fresh lama tetap dipakai.
V2 hanya menambahkan:
- `expired_records`
- `domain_legs`

Jadi tidak perlu menghapus database lama.

## Deploy ke Cloudflare Pages

1. Upload seluruh project ke GitHub.
2. Cloudflare Pages:
   - Build command: `exit 0`
   - Build output directory: `public`
3. Tambahkan D1 Binding:
   - Variable name: `DB`
   - pilih database D1 Anda.
4. Redeploy.

API otomatis membuat tabel baru saat pertama dibuka.

## APP_TOKEN opsional

Tambahkan secret `APP_TOKEN` di Cloudflare agar database tidak terbuka untuk publik.
Kemudian klik tombol 🔐 pada web dan masukkan token yang sama.
