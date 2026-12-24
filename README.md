# Azedev OS

Azedev icmasının Discord botu. Məqsədi üzvləri xal dalınca qaçırmaq yox, bir-biri ilə tanış etmək, kömək edəni görünən etmək və adminə serverdə nəyin işləyib-işləmədiyini göstərməkdir.

Botun bütün mətnləri Azərbaycan dilindədir. İngiliscəyə keçmək üçün: `/ayar language`.

## Nə edir

| Nə | Necə işləyir | Nə vaxt |
|---|---|---|
| **Yeni üzvün qarşılanması** | Tək bir asan sual və “Özünü təqdim et” düyməsi. İlk mesajına 20 dəqiqə cavab verən olmasa, “Greeter” rolu xəbərdar edilir, ertəsi gün bir dəfə də xatırladılır (bu vaxta qədər mövzunu bilən üzv çağırılıbsa, xatırladılmır). Təqdimatdan sonra ona mövzusuna yaxın, cavab gözləyən bir mesaj və ya günün sualı göstərilir. Təqdimatına kimsə cavab yazanda bildiriş gedir | Üzv qoşulanda |
| **Günün sualı** | AI-nin yazdığı sual (AI işləməsə, hazır suallardan biri), cavablar üçün ayrıca mövzu (thread). Heç kim cavab yazmasa, sual daha bir gün açıq qalır | Hər gün 10:00 (dəyişmək üçün: `/ayar daily-hour`) |
| **Gündəlik tapşırıqlar** | 3 kiçik tapşırıq. Yeni üzvə asanları düşür, serverdə mümkün olmayan tapşırıq verilmir. `/quests` həm də cavab gözləyən real mesajların linkini göstərir | Hər gün |
| **Suala kömək** | Üzv `/preferences`-də bildiyi mövzuları seçir (backend, dizayn, karyera...). O mövzuda sual və ya yeni üzvün təqdimatı bir saat cavabsız qalsa, bot iki nəfəri həmin kanala çağırır, təqdimatlar birinci. Hər kəsi gündə ən çoxu bir dəfə, 4 çağırışa cavab yazmayanı həftədə bir dəfə | 09:00–22:00, şənbə və bazar 11:00-dan |
| **Seriya** | Ardıcıl aktiv həftələr. Həftədə bir gün yazmaq bəsdir, bir həftə buraxanda seriya itmir | Hər həftə |
| **Birgə hədəf** | Adi həftədən bir az aşağı, yəni çatmaq mümkün olan hədəf; töhfə verən hər kəsə eyni mükafat | Bazar ertəsi 10:30 |
| **Anonim sorğu** | İcma haqqında bir cümlə, 1-5 bal. Nəticə ən azı 5 cavab olanda göstərilir və növbəti günün sualı həmin mövzuda olur | Çərşənbə axşamı 12:00 – cümə axşamı 12:00 |
| **Coffee Roulette** | Yalnız özü qoşulanlar üçün: təsadüfi cütə gizli mövzu (thread) və söhbət üçün 3 sual. Mükafat hər ikisi “Görüşdük” basandan sonra verilir. İştirakçı çatmasa, ən çoxu 4 həftədə bir dəfə qısa dəvət paylaşılır | Cümə 12:00, cütsüz qalanlar üçün şənbə 12:00 |
| **Həftənin yekunu** | Birlikdə görülən işlər, kömək edənlər və ən çox cavab alan sual | Bazar 20:00, həftədə ən azı 5 aktiv üzv olanda |
| **İcmanın vəziyyəti** | Admin üçün həftənin bir addımı (nə, niyə, necə), bir gündən çox cavab gözləyən mesajların linkləri, əvvəlki addımın nəticəsi, sonra ümumi rəqəmlər. Addım canlı görüşdürsə, “Canlı görüş yarat” düyməsi Discord tədbiri yaradır | Bazar ertəsi 09:00 və ya `/health` |

Saatlar Bakı vaxtı ilədir. Bot həmin vaxt işləmirsə, həmin gün bir az gec paylaşır.

### Psixoloji hissə

- **`/quiz`**: 6 qısa vəziyyət. Üzv serverdə necə iştirak etməyi sevdiyini tapır (kömək edən, əlaqə quran, hədəf qoyan, kəşf edən) və tapşırıqları buna uyğunlaşır. Cavablarda heç bir üsul üstün olmasa, bot nəticə çıxarmır; üzv istəsə, üsulu özü seçir.
- **`/insights`**: üzvün son 28 gündə nə etdiyi, `/quiz`-də nəyi seçdiyi və ikisinin nə qədər uyğun gəldiyi. Sonda bir kiçik addım təklif olunur və haradan başlamaq göstərilir: cavab gözləyən real mesaj və ya günün sualı. Növbəti dəfə əvvəlki addımın nəticəsi görünür. Qiymət (bal) verilmir, yalnız öz əvvəlki 28 günü ilə müqayisə olunur (buna məlumat çatmayanda son iki həftə yan-yana göstərilir). Yalnız özü razılıq verəndən sonra və yalnız özünə görünür.
- **`/health`**: adminə bu həftə üçün bir konkret addım və icmanın ümumi mənzərəsi. Yeni üzvlərin neçə faizi cavab alır, neçə nəfər uzaqlaşır (ad yox, say), hansı saatlar canlıdır. Həftəlik hesabat verdiyi addımı yadda saxlayır və vaxtı çatanda “o vaxt / indi” müqayisəsini göstərir. Bunun üçün admin hesabatı kanalı təyin olunmalıdır.

Bunlar diaqnoz və ya şəxsiyyət testi deyil: bot yalnız fəaliyyət saylarını oxuyur.

## Əmrlər

| Hamı üçün | |
|---|---|
| `/help` | Nədən başlamalı |
| `/quests`, `/daily view`, `/goal` | Bugünkü tapşırıqlar, günün sualı, birgə hədəf |
| `/thanks` və ya `!təşəkkür` | Kömək edənə təşəkkür (gündə 5 nəfərə qədər) |
| `/profile`, `/achievements`, `/leaderboard`, `/shop view` | İrəliləyiş, nailiyyətlər, liderlər, mağaza |
| `/quiz`, `/insights` | Yuxarıdakı psixoloji hissə |
| `/preferences`, `/mydata` | Seçimlər; öz məlumatlarını yükləmək və ya silmək |

| Adminlər üçün | |
|---|---|
| `/ayar setup` | Çatışmayan kanal və rolları yaradır |
| `/ayar view`, `channel`, `off`, `role`, `daily-hour`, `admin`, `language` | Tənzimləmələr |
| `/health` | Bu həftənin addımı və icmanın vəziyyəti |
| `/daily trigger` | Bugünkü sualı paylaşır və ya dəyişir (cavab yazan yoxdursa) |
| `/shop add`, `/shop remove` | Rolu AzC ilə satışa çıxarmaq |
| `/notify` | `@everyone` ilə elan (əvvəlcə ön baxış göstərilir). Mətn yazmasan, bot özü haqqında hazır elan təklif edir |

## Quraşdırma

Node.js 22 və ya daha yeni versiya məsləhətdir (ən azı 20.12).

1. [Discord Developer Portal](https://discord.com/developers/applications)-da tətbiq yarat. **Bot** bölməsində **Server Members Intent** və **Message Content Intent** seçimlərini aç. Tokeni də həmin bölmədə **Reset Token** düyməsi ilə al: yalnız bir dəfə göstərilir, heç kimə vermə.
2. Botu serverə dəvət et (`CLIENT_ID` yerinə öz tətbiqinin ID-sini yaz):

   ```
   https://discord.com/oauth2/authorize?client_id=CLIENT_ID&permissions=17987591719952&scope=bot%20applications.commands
   ```

   Bu linkdəki icazələr: kanalları görmək, mesaj, embed, fayl və mövzu (thread) göndərmək, mesaj tarixçəsini oxumaq, rolları qeyd etmək, kanal, rol və mövzuları idarə etmək (**Manage Threads**), tədbir yaratmaq (**Create Events**). Administrator icazəsi lazım deyil.
   Bot bir icma üçündür. Əvvəlcə **Installation** bölməsində **Install Link** üçün **None** seç, sonra **Bot** bölməsində **Public Bot** seçimini söndür. 3-cü addımda `.env` faylına `DISCORD_GUILD_ID` də yaz: bot başqa serverlərdə heç nə etmir. Serverin ID-sini götürmək üçün Discord-da **Settings → Advanced → Developer Mode** aç, sonra serverin adına sağ klik edib **Copy Server ID** seç.
   Serverdə moderasiya üçün iki mərhələli giriş (2FA) tələb olunursa, botun sahibinin Discord hesabında da 2FA açıq olmalıdır, yoxsa bot kanal və rol yarada bilmir.
3. Kodu hazırla və işə sal:

   ```bash
   git clone https://github.com/Really-y/discord-azedev-bot && cd discord-azedev-bot
   npm ci --include=dev
   cp .env.example .env      # DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_GUILD_ID yaz
   npx prisma migrate deploy
   npm run build
   npm start
   ```
   Prisma-nın yeni versiya təklifinə məhəl qoyma.

   **Bot ilk dəfə işə düşən kimi** `daily-question`, `coffee-roulette` və `leaderboard` kanallarını və üç səviyyə rolunu yaradır, saat 10:00–22:00 arasıdırsa, günün sualını da paylaşır. Bunun üçün öz kanalların varsa, `npm start`-dan əvvəl onların ID-lərini `.env` faylında `DAILY_QUESTION_CHANNEL_ID`, `COFFEE_ROULETTE_CHANNEL_ID` və `LEADERBOARD_CHANNEL_ID` sətirlərinə yaz (kanala sağ klik → **Copy Channel ID**).
4. Discord-da `/ayar setup` yaz. Bu, qalan kanalları yaradır: yeni üzvlər, icma və admin hesabatı. Bunlar üçün oxşar kanalın artıq varsa (məsələn, `#ümumi`), əvvəlcə onu `/ayar channel` ilə seç ki, bot ikincisini yaratmasın. Sonra server tənzimləmələrində botun rolunu verəcəyi rollardan (Active Member, Veteran, Elite, Greeter, Daily Question) yuxarı çək. `/ayar view` işləməyən tənzimləməni ⚠️ ilə göstərir.
5. “Greeter” rolunu yeni üzvləri qarşılamaq istəyən 2-3 nəfərə ver. Moderator rolun varsa, onu da seçə bilərsən: `/ayar role`. Bot bu rolu yalnız çağırır, heç kimə vermir.
6. Bot daim işləməlidir. Server yenidən başlayanda və ya xəta olanda özü qalxsın deyə, `npm start`-ı dayandır (Ctrl+C) və əvəzinə pm2 işlət. İkisi eyni anda işləməsin:

   ```bash
   npm i -g pm2
   pm2 start dist/index.js --name azedev --kill-timeout 15000
   pm2 save
   pm2 startup               # çıxan əmri kopyalayıb işə sal
   ```

   Loglar: `pm2 logs azedev`. `--kill-timeout` vacibdir: bot dayananda başladığı paylaşımı bitirir, yoxsa eyni paylaşım iki dəfə gedə bilər.

**Ehtiyat nüsxəsi (backup):** xallar və səviyyələr yalnız bir faylda, `prisma/dev.db`-dədir. Bot işləyərkən onu `cp` ilə köçürmə, nüsxə yarımçıq qala bilər. Layihə qovluğunda bunu yaz:

```bash
mkdir -p ~/azedev-backup
echo "VACUUM INTO '$HOME/azedev-backup/$(date +%F-%H%M).db'" | npx prisma db execute --stdin --schema prisma/schema.prisma
```

Həftədə bir dəfə kifayətdir. Faylı başqa kompüterə də köçür və köhnə nüsxələri sil: `/mydata delete` onlara çatmır.

**Bir funksiyanı söndürmək:** `/ayar off` ilə onun kanalını və ya rolunu seç. Kanalı silmək kifayət deyil: bot günün sualı, Coffee Roulette və liderlər kanallarını növbəti dəfə işə düşəndə yenidən yaradır.

### Köhnə versiyadan keçid

Əvvəlcə köhnə botu dayandır (`npm run dev` də daxil olmaqla). Eyni anda iki bot işləməsin.

```bash
cp prisma/dev.db prisma/dev.backup.db   # DATABASE_URL-dəki faylı köçür
git pull && npm ci --include=dev
npx prisma migrate deploy
npm run build
npm start                                # daimi işləmək üçün: yuxarıdakı pm2 bəndi
```

- `P3005` xətası çıxsa, bir dəfə `npx prisma migrate resolve --applied 20260708144254_init` yaz, sonra `npx prisma migrate deploy` əmrini təkrarla.
- Yenilənmə yarımçıq kəsilsə (`P3009`), nüsxəni geri qaytar (`cp prisma/dev.backup.db prisma/dev.db`) və `npx prisma migrate deploy` əmrini təkrarla.
- `.env` faylını yeni `.env.example` ilə müqayisə et və çatışmayan sətirləri əlavə et.

**Bot işə düşəndən sonra:**

1. Oxşar kanalların varsa, `/ayar channel` ilə seç, sonra `/ayar setup` yaz. Bunsuz qarşılama, birgə hədəf, sorğu və admin hesabatı işləmir.
2. `/ayar view` yaz və ⚠️ ilə başlayan sətirləri düzəlt.
3. “Greeter” rolunu 2-3 nəfərə ver.
4. “Active Member”, “Veteran” və “Elite” rollarını indi hər üzv qeyd (ping) edə bilir. Server tənzimləmələrində bu üç rolda **Allow anyone to @mention this role** seçimini söndür. “Greeter” rolunda açıq qalsın.
5. “Canlı görüş yarat” düyməsi üçün botun roluna **Create Events** icazəsi ver. Görüş gizli səsli kanalda olacaqsa, bot həmin kanalı görməli və ona qoşula bilməlidir (**View Channel**, **Connect**). Botun roluna **Manage Threads** icazəsi də ver: onsuz dəyişdirilən günün sualının boş mövzusu kanalda qalır.
6. Yeni üzvləri başqa bot da salamlayırsa, birini söndür.
7. Üzvlərə `/notify` ilə xəbər ver.

**Geri qayıtmaq lazım olsa:** botu dayandır və yaz:

```bash
rm -f prisma/dev.db-journal
cp prisma/dev.backup.db prisma/dev.db
git checkout 0809ceb && npm ci
rm -rf dist && npm run dev               # köhnə versiya yalnız belə işə düşür
```

Yenilənmədən sonra yığılan xallar itir. Yenidən yeniləmək üçün əvvəlcə `git checkout master` yaz.

Xallar, XP və səviyyələr qalır. Bunlar dəyişir:

- Bot artıq aktiv olmayanlara özbaşına şəxsi mesaj yazmır. Xatırlatmanı üzv `/preferences` ilə özü açır.
- Coffee Roulette-ə hər kəs özü qoşulur: “Qoşul” düyməsi və ya `/preferences`. Köhnə bot hamını özü seçdiyi üçün siyahı sıfırdan başlayır; cüt alınmasa, bot ilk cümə kanalda dəvət paylaşır.
- Coffee Roulette `@everyone` işlətmir və xalı yalnız hər iki üzv görüşü təsdiqləyəndən sonra verir.
- Mesaj və səsli kanal XP-si birlikdə gündə 150 ilə məhdudlaşır, yəni çox yazmaq üstünlük vermir.
- `/profile` və `/leaderboard` yalnız yazan üzvə görünür, istəsə “Kanalda paylaş” düyməsini basır. Kanalda yalnız yeni rol və kömək nailiyyətləri təbrik olunur.
- `/daily` indi `/daily view` və `/daily trigger` əmrlərinə bölünüb.
- Yeni kanallar (`welcome`, `community`, `admin-report`) yalnız `/ayar setup` yazandan sonra yaranır. O, “Daily Question” rolunu da yaradır: bu rolu yalnız günün sualının altındakı düyməni basan üzv alır və yalnız o, bildiriş görür.

## Məxfilik

- Mesajların mətni saxlanmır, loga yazılmır və AI-yə göndərilmir. AI-yə ad və ID də getmir.
- Kimin kimə yazdığı saxlanmır, yalnız gündəlik saylar saxlanır.
- Cavab gözləyən mesajın mətni yox, yalnız linki və ümumi mövzusu (məsələn, “backend”) qeyd olunur: cavab gələnə qədər, ən çoxu 7 gün. Hamıya açıq kanallarda bir gündən çox gözləyənlərin linki admin hesabatında və bazar günü yekununda görünür.
- Fərdi icmalı yalnız üzvün özü görür. Adminə 5 nəfərdən kiçik qruplar göstərilmir.
- Həftəlik sorğu bağlananda səsləri üzvlərlə əlaqələndirən açar silinir.
- `/mydata delete` hər şeyi silir və bot həmin üzvü bir daha qeyd etmir. Silinənlərin izi hər gecə 04:20-də baza faylından da təmizlənir. Öz ehtiyat nüsxələrini (backup) köhnələndə özün sil.
- Serverdən çıxan üzvün məlumatları 180 gündən sonra özü silinir, çünki o, `/mydata` əmrini daha işlədə bilmir. Bu müddətdə qayıtsa, xalları və səviyyəsi yerində qalır.
- Kimin kimə təşəkkür etdiyi bir gündən sonra bazadan silinir.

## İnkişaf etdirənlər üçün

```bash
npm run dev         # dəyişikliklə yenidən başlayan rejim
npm test            # vahid testlər
npm run test:e2e    # real bot prosesi, saxta Discord serveri ilə
npm run lint
```

Quruluş, qaydalar və qərarların səbəbi: [ARCHITECTURE.md](ARCHITECTURE.md).
