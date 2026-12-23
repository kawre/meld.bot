# Meldbot

Minimalistyczny czat z modelami z subskrypcji ChatGPT, Claude i Google Antigravity. Jeden kod React działa jako aplikacja desktopowa (Electron) i PWA, a do tego jest aplikacja na telefon.

Wszystko trzyma jeden serwer Meldbota: rozmowy, agentów, ustawienia i pracę w toku. Komputer, przeglądarka i telefon pokazują jego stan na żywo, więc na każdym ekranie widać to samo.

Szefem jest Meld Bot. Na proste pytania odpowiada sam, a większe zadania dzieli między agentów i składa z ich wyników jedną odpowiedź. W zespole ma Byte'a (programowanie), Lunę (teksty), Atlasa (planowanie) i agentów, których sam dodasz. Z każdym możesz też porozmawiać bezpośrednio: są w pasku po lewej, pod szefem. Agentów ułożysz i połączysz w grupy przeciąganiem (upuszczenie jednego na drugiego tworzy grupę) albo z menu pod prawym przyciskiem myszy (Shift+F10, a na dotyku przytrzymanie palcem). Układ jest wspólny dla wszystkich urządzeń.

Na desktopie każdy agent ma własne konto i model, więc subskrypcje działają jednocześnie. Model wybierasz przy tworzeniu agenta albo w jego oknie edycji. Własnych agentów, z imieniem, wyglądem i wskazówkami, dodasz plusem w pasku („Nowy agent”); Meld Bot też może zlecać im pracę. Po najechaniu na nazwę agenta nad rozmową zobaczysz jego konto i model, a pod „Ustawienia agenta” dodasz własne wskazówki. Zadanie zlecone przez Meld Bota zużywa limity kont wszystkich, którzy nad nim pracują.

Podczas pracy agenci piszą, co właśnie robią, np. czego szukają. Możesz im wtedy coś dopisać: agent uwzględni to od razu, bez zaczynania od nowa. Dopisek do Meld Bota dostaje cały pracujący zespół. Jeśli odpowiedź zdążyła się skończyć, dopisek staje się następnym pytaniem.

## Wspólny serwer

- **Na komputerze** serwer działa w samej aplikacji. Bazę ma w `~/.meldbot/meldbot.db` i używają jej razem okno oraz `npm run phone`. Prowadzi ją ten program, który wystartował pierwszy; gdy się zamknie, przejmuje ją drugi.
- **Gdzie indziej**, np. na VPS-ie, uruchamia go `npm start` (niżej: „Serwer”). Bazę ma wtedy w `data/`.

Agent pracuje dalej, gdy rozłączysz telefon albo zamkniesz kartę. Po zamknięciu okna na komputerze aplikacja najpierw dokańcza odpowiedzi w toku i dopiero wtedy się wyłącza. Dopisać coś, zatrzymać odpowiedź albo zgodzić się na polecenie możesz z dowolnego ekranu.

Zapisuje tylko serwer, a agenci i konta mają numer wersji. Gdy ktoś w międzyczasie zmienił to samo na innym urządzeniu, zapis zostanie odrzucony z wyjaśnieniem, zamiast skasować tamtą zmianę.

Każde urządzenie ma kopię rozmów, więc historię przeczytasz też bez połączenia. Wiadomość, która nie doszła, wyślesz później przyciskiem „Ponów”.

Z innym serwerem łączysz się w oknie „Serwery” (Ctrl/Cmd+Shift+S albo „Dodaj serwer” w panelu na dole paska). Jest tam polecenie, które instaluje Meldbota na nowym serwerze. Żeby się połączyć, skanujesz kod QR, w którym jest adres i kod dostępu, albo wpisujesz jedno i drugie ręcznie. Po zeskanowaniu kamera od razu się wyłącza, dane trafiają do pól, a Meldbot sprawdza połączenie. Serwer trafia na listę dopiero, gdy kod pasuje. Otwarty panel na dole paska co 5 sekund mierzy, jak szybko odpowiadają serwery: trzy kreski to mniej niż 100 ms, dwie mniej niż 300 ms, jedna więcej.

Kod QR pokaże urządzenie, które już jest połączone (Ustawienia serwera → „Połącz urządzenie”), albo serwer poleceniem `npm run code`. To zwykły link, więc telefon otworzy go też aparatem i zaloguje się od razu. Kto ma ten kod, ma dostęp do wszystkich rozmów.

Ikona na dole paska pokazuje, gdzie działa otwarty serwer: komputer albo chmura. Po najechaniu rozwija się w panel, w którym przełączysz serwer i otworzysz ustawienia. **Ustawienia serwera** (agenci, konta, łączenie urządzeń) są wspólne dla wszystkich urządzeń, a **ustawienia użytkownika** (motyw, blokada) dotyczą tylko tego, przy którym siedzisz.

Każdy serwer ma osobne logowanie i pamięć, a interfejs pobiera ze sobą, więc może mieć inną wersję niż pozostałe. Adres musi być po HTTPS albo w sieci Tailscale. Serwery nie wymieniają się danymi. Żeby przenieść wszystko na inny, zamknij oba i skopiuj plik `meldbot.db` (oraz `meldbot.db-wal`, jeśli jest).

## Desktop

```bash
npm install
npm run package             # aplikacja w release/ (Windows: ZIP i win-unpacked/, Linux: AppImage, macOS: DMG)
npm run package:installer   # instalator Windows
```

Instalator (`Meldbot-Setup-….exe`) instaluje aplikację bez pytań i od razu ją otwiera. Przy pierwszym uruchomieniu wybierasz, gdzie ma działać Meldbot: na tym komputerze albo na VPS, na którym instaluje go jedno polecenie. Potem podłączasz subskrypcje.

### Subskrypcje

Meldbot uruchamia oficjalny program dostawcy, zalogowany na Twoje konto. Działa to tylko na desktopie i zużywa limity konta. Meldbot nie oferuje logowania i nie czyta tokenów.

| Konto | Program | Logowanie | Co może |
| --- | --- | --- | --- |
| ChatGPT | [Codex CLI](https://learn.chatgpt.com/codex/cli) | `codex login` | wyszukiwarka i polecenia, pyta o zgodę |
| Claude | [Claude Code](https://code.claude.com/docs/en/setup) | `claude auth login` | wyszukiwarka i polecenia, pyta o zgodę |
| Google | [Antigravity CLI](https://antigravity.google) | `agy login` | wyszukiwarka i polecenia, pyta o zgodę |

Do ekranu wyboru wrócisz w ustawieniach serwera: „Zobacz wszystkie konta”.

### Polecenia

Agenci mogą uruchamiać polecenia na Twoim komputerze. Przed każdym Meldbot pokazuje jego treść i pyta o zgodę na wszystkich otwartych ekranach, chyba że pozwolisz agentowi na wszystko do końca tej odpowiedzi; Codex i `agy` tak samo pytają o zmiany w plikach. Po zatrzymaniu odpowiedzi jej polecenia też się kończą.

Zgodzić się można tylko przez połączenie, którego nikt nie podejrzy ani nie podmieni: w oknie na komputerze, przez HTTPS albo Tailscale. Na telefonie w domowym Wi-Fi zobaczysz prośbę i możesz odmówić, a zgodę dasz na komputerze.

Bez pytania działa to, na co pozwalają Twoje własne reguły w `~/.codex/rules`. `agy` bez pytania zapisuje w folderze tymczasowym i robi to, na co pozwalają reguły w `~/.gemini/antigravity-cli/settings.json`.

Paczki nie są podpisane certyfikatem. Smart App Control w Windows 11 blokuje instalator i może zablokować także `Meldbot.exe`. Wtedy uruchamiaj aplikację przez `npm run desktop`, zainstaluj PWA albo podpisz paczkę.

## Serwer w kontenerach, z komputerem dla agentów

Na serwerze z Linuksem i połączonym Tailscale wklej w terminalu:

```bash
curl -fsSL https://github.com/kawre/meld.bot/releases/latest/download/install.sh | sudo bash
```

To samo polecenie pokazuje aplikacja na komputer po wybraniu **Dodaj serwer**. W razie potrzeby instaluje Dockera, a na końcu pokazuje kod QR i link, którymi połączysz aplikację albo telefon. Uruchomione drugi raz aktualizuje Meldbota. Pliki dla niego robi `npm run package:server`; trzeba je dołączyć do wydania na GitHubie. Z kopii projektu instaluje `bash docker/install.sh`.

Instalator sam ustala kod dostępu, buduje obrazy, uruchamia całość i pokazuje kod QR. Po otwarciu Meldbota wybierasz, które programy pobrać (Codex, Claude Code, Antigravity), a potem do każdego raz się logujesz przyciskiem „Zaloguj”: otwiera się strona dostawcy, a Meldbot nie widzi Twojego hasła. Gdy na serwerze jest Tailscale, Meldbot jest dostępny tylko w tej sieci; bez niego tylko na samym serwerze, więc wystaw go przez HTTPS (niżej). Drugie uruchomienie aktualizuje Meldbota i pobrane programy, a rozmowy, konta i kod zostają.

Agenci mają tu własny mały komputer: Linuksa z przeglądarką i terminalem. Robią na nim, co chcą, i nie pytają o zgodę. Karty, logowania w przeglądarce i pliki zostają między odpowiedziami.

```
Ty → server → gateway → computer
                 └────→ publiczny internet
```

- `computer` widzi tylko bramkę: nie ma dostępu do rozmów, kont, kodu dostępu, samego serwera, sieci domowej ani Tailscale. Agent nie ma w nim roota.
- `gateway` wypuszcza z niego tylko ruch do stron w publicznym internecie (`docker/gateway.js`).
- `server` nie daje agentom żadnych poleceń u siebie, a programy z kontami działają w nim jako inny użytkownik, który nie przeczyta bazy.

To kontener, a nie maszyna wirtualna, więc ma wspólne jądro z serwerem. Agent, którego oszuka treść strony, może zrobić wszystko, na co pozwala jego komputer, dlatego nie loguj go w przeglądarce do ważnych kont.

Agentów zaczynających od zera dostaniesz, usuwając pliki ich komputera: `docker compose rm -sf computer && docker volume rm meldbot_computer`, a potem znowu `bash docker/install.sh`.

## Serwer (PWA)

1. Skopiuj `.env.example` do `.env`, ustaw `MELDBOT_PASSWORD` i `MELDBOT_ACCOUNTS=1`.
2. `npm install`, `npm run build`, `npm start`. Serwer działa na `http://localhost:5173`.
3. Aby otworzyć aplikację na telefonie, wystaw ten port przez HTTPS, np. za Caddy:

   ```
   czat.twojadomena.pl {
     reverse_proxy 127.0.0.1:5173
   }
   ```

4. Otwórz adres, wybierz „Zainstaluj” lub „Dodaj do ekranu głównego” i podaj kod dostępu. Aby `npm run code` pokazywał też kod QR, wpisz ten adres w `.env` jako `MELDBOT_URL`.

Opcja `MELDBOT_ACCOUNTS=1` udostępnia użytkownikom serwera konta zalogowane na jego komputerze. Włącz ją tylko dla zaufanych urządzeń. Bez niej serwer udostępnia historię bez modeli.

Same pliki z `dist/` na zwykłym hostingu nie wystarczą, bo rozmowę z modelem prowadzi `server/`.

## Telefon (Expo Go)

1. Zainstaluj na telefonie [Expo Go](https://expo.dev/go) i połącz go z tą samą siecią Wi-Fi co komputer.
2. Raz: `npm install` oraz `npm install --prefix mobile`.
3. `npm run phone`, a potem zeskanuj kod QR (iPhone: aparatem, Android: w Expo Go).

Kod QR od razu łączy telefon z serwerem, który `npm run phone` uruchamia na komputerze.

Dla telefonu każdy serwer jest taki sam, obojętnie czy działa na komputerze, czy na VPS-ie. Aby dodać następny, otwórz zakładkę „Serwery” (albo „Zmień serwer”, gdy nie ma połączenia) i zeskanuj kod QR (przycisk po lewej u góry) albo wybierz „+” i wpisz adres, a po sprawdzeniu połączenia kod dostępu. Serwer w sieci Tailscale wymaga włączonego Tailscale także na telefonie.

Każdy serwer ma na telefonie własny kod i własną kopię rozmów, więc nic nie przechodzi między nimi. Usunięcie z listy kasuje je tylko z telefonu. Aplikacja otwiera się na ostatnio wybranym serwerze, a nowy kod parowania z `npm run phone` wybiera serwer, który go wydał. Samą aplikację Expo Go nadal pobiera z komputera, więc `npm run phone` musi działać przy jej uruchamianiu.

Połączenie w sieci domowej nie jest szyfrowane, więc nie używaj go w publicznym Wi-Fi. Kod parowania leży w `~/.meldbot-phone/code.txt`; usuń ten plik, żeby odłączyć telefony. Gdy komputer ma kilka sieci, wskaż adres zmienną `MELDBOT_HOST`.

W zakładce „Agenci” przycisk „+” dodaje agenta, a ołówek włącza edycję grup: agentów i całe grupy przeciąga się za uchwyt albo po przytrzymaniu, a na miejscu można dodać grupę, zmienić jej nazwę i ją usunąć. Dotknięcie nazwy agenta w rozmowie otwiera jego okno z ustawieniami i poleceniami tej rozmowy.

Aplikacja jest w `mobile/`, a logikę czatu bierze z `src/lib/` i `core/`, wspólnych z wersją na komputer. Listę serwerów trzyma `mobile/src/servers.ts`, otwarty serwer `session.ts`, a kopię rozmów `cache.ts`; żaden z nich nie zna Expo, które podłącza dopiero `connection.ts`. Listę agentów i przeciąganie rysuje `mobile/src/crew/`: `lines.ts` liczy, gdzie co wyląduje, a układ zmienia wspólny `src/lib/layout.ts`.

## Okno u siebie, aplikacja na VPS-ie

Potrzebny jest tylko folder `electron/`, Node.js i działający klucz SSH.

To prostszy sposób bez HTTPS: samo okno, które łączy się tunelem SSH.

1. Na VPS-ie: kroki 1 i 2 z sekcji „Serwer (PWA)”
2. U siebie: `scp -r kawre@ADRES-VPS:meldbot/electron meldbot-okno`
3. W `meldbot-okno/remote.json` wpisz ten sam adres (albo alias z `~/.ssh/config`, np. gdy SSH ma inny port)
4. W `meldbot-okno`: `npm install`, potem `npm start`

Nakładka sama zestawia tunel SSH i wznawia go po zerwaniu sieci.

## Praca nad kodem

```bash
npm run dev           # wersja webowa, konta przez MELDBOT_ACCOUNTS=1 w .env, osobna baza w node_modules/.meldbot
npm run dev:desktop   # okno Electrona z podglądem zmian
npm run desktop       # Electron na zbudowanych plikach
npm test
```

Architektura jest heksagonalna: `core/` nie importuje niczego spoza siebie, reszta to adaptery.

- `core/`: wspólny stan wszystkich urządzeń (`hub.js`), jedna odpowiedź od początku do końca (`run.js`, `timeline.js`), prośby o zgodę (`asks.js`), rozmowa i ustawienia (`chat.js`), praca szefa z zespołem (`lead.js`), dopisywanie w trakcie odpowiedzi (`talk.js`) oraz porty, czyli wymagania wobec dostawcy, bazy, ustawień i sejfu na klucze (`ports.js`)
- `providers/`: dostawcy modeli: `chatgpt.js`, `claude.js`, `antigravity.js`, wspólny `acp.js` dla agentów z Agent Client Protocol i `process.js` do uruchamiania programów; `accounts.js` zbiera te z kontem na komputerze
- `server/`: baza SQLite (`store.js`), ustawienia (`settings.js`), API i zdarzenia na żywo (`api.js`), złożenie całości (`backend.js`), jeden serwer dla dwóch programów na komputerze (`host.js`), a do uruchamiania `index.js` i `phone.js`
- `docker/`: kontenery na serwer: instalator, komputer agentów (`computer/`) i bramka, która go odcina (`gateway.js`)
- `electron/`: okno (`main.js`), serwer w aplikacji i protokół `app://` (`local.js`), sejf systemowy (`vault.js`), lista serwerów (`servers.js`), tunel SSH (`remote.js`)
- `src/lib/`: klient API, lustro serwera na urządzeniu (`mirror.ts`), rozmowy, układ panelu (`layout.ts`), kopia w IndexedDB, załączniki, dyktowanie, aktualizacje PWA
- `src/connect/`: okno „Serwery”; adres z kodem opisuje `core/link.js`, a sprawdza go `core/entrance.js`, wspólny z telefonem
- `src/design/`: kolory, rozmiary i nazwy ikon, wspólne dla komputera i telefonu
- `src/ui/`, `mobile/src/ui/`: podstawowe komponenty komputera i telefonu
- `src/components/`, `src/styles.css`: ekrany i ich układ
- `src/skin/`: wygląd i animacje agentów: port (`contract.ts`), adapter biblioteki z postaciami (`bloub/`) i wybór skórki (`index.ts`)

### Wspólny wygląd ekranów

Kolory, rozmiary i czasy animacji są w `src/design/tokens.ts`: komputer dostaje je jako zmienne CSS (`css.ts`), a telefon przez `mobile/src/theme.ts`. Ekrany składają się z komponentów o tych samych nazwach (`Round`, `Button`, `Field`, `Row`, `Sheet`…) z `src/ui/` i `mobile/src/ui/`; właściwości, które na obu znaczą to samo, opisuje `src/design/contract.ts`. Zmiana w jednym z tych miejsc zmienia wszystkie ekrany.

Nowa ikona to nazwa w `src/design/icons.ts` i jej rysunek w `Icon.tsx` każdej platformy, która jej używa. Nowy komponent dodaj dopiero wtedy, gdy potrzebują go dwa ekrany: plik w `ui/`, a wspólne właściwości w `contract.ts`. `test/design.test.js` nie przepuści ekranu z własnym kolorem, przyciskiem albo polem.

### Inny wygląd agentów

Napisz skórkę zgodną z typem `Skin` z `src/skin/contract.ts` i wskaż ją w `src/skin/index.ts`; reszta aplikacji się nie zmienia. Najmniejszy przykład to `test/letters.tsx`, na którym `test/skin.test.js` sprawdza, że podmiana działa.

### Problematyczne sesje

`test/sessions/` odtwarza rozmowy, które kiedyś się zepsuły: atrapa zastępuje tylko program z kontem, reszta (adapter, rdzeń, baza, API, stan na urządzeniu) jest prawdziwa. Nowy przypadek to nowy plik z polami `seen` (co się stało), `accounts` (jak zachował się program) i `play` (co robi użytkownik i co ma zobaczyć). Po każdej sesji test sprawdza też wspólne zasady: nic nie wisi, żadna wiadomość nie ginie, a plan szefa nie trafia na ekran.

### Nowa subskrypcja

1. Dodaj plik w `providers/`. Agent z ACP to sama konfiguracja, jak `antigravity.js`; inne API implementuje `reply()`.
2. Dopisz go do listy w `providers/accounts.js`.

Formularz w ustawieniach, walidacja i szyfrowanie powstają z opisu pól (`fields`). Przed podłączeniem subskrypcji sprawdź, czy jej regulamin pozwala na użycie w innych aplikacjach.

Kliknięcie agenta otwiera ostatnią rozmowę z nim; starsze znajdziesz, otworzysz i usuniesz w oknie wyszukiwania (lupa). Załączniki: obrazy i pliki tekstowe do 400 kB.

Dyktowanie działa tylko w przeglądarce i PWA; mowę rozpoznaje dostawca przeglądarki (np. Google lub Apple).

Skróty: Ctrl/Cmd+K nowa rozmowa, Ctrl/Cmd+B panel agentów, Ctrl/Cmd+Shift+S zmiana serwera, Shift+Enter nowa linia.
