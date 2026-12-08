# E0. Spike

Cel: działające środowisko dev i odpowiedzi na cztery pytania, od których zależą decyzje D4 i D7 oraz zakres E1 i E2. Szacunek: 2 dni.

Wynik każdego ticketu zapisz jako krótką notatkę pod ticketem w tym pliku, a decyzję przenieś do [02-decyzje.md](02-decyzje.md).

## Tickety

### E0.1 Środowisko dev

- [x] Status

- **Cel:** uruchomić serwer i web z brancha `t3code-projects` na odizolowanym stanie.
- **Kroki:**
  1. Node 26.14 i `vp i` według [00_development.md](../docs/operations/00_development.md).
  2. Uruchom dev serwer z własnej powłoki. Nigdy nie uruchamiaj serwera na `~/.t3/userdata`.
  3. Włącz providera `Replay (dev)` oraz po jednym prawdziwym: Claude i Codex.
  4. Dodaj remote `upstream` wskazujący na `pingdotgg/t3code`.
- **Akceptacja:** wątek na `Replay (dev)` kończy turę; `vp run check:changed` przechodzi na czystym branchu.
- **Szacunek:** 0,5 dnia.
- **Wynik (2026-12-07):** serwer i web z `t3code-projects` działają na odizolowanym `T3CODE_HOME`, nie na `~/.t3/userdata`. Wątek na `Replay (dev)` kończy turę. Prawdziwe Claude i Codex nie zostały włączone, bo środowisko nie ma subskrypcji ani kluczy; kroki wymagające tych providerów w E0.2–E0.5 są oznaczone jako niezweryfikowane. W sandboksie `vp typecheck` pada na braku `FSPY_PAYLOAD` (runner `vp`), więc typecheck uruchamiano bezpośrednio przez `effect-tsgo tsrs --noEmit` w każdym pakiecie.

### E0.2 Koszt przeładowania wątku po zmianie `runtimePolicy`

- [ ] Status

- **Pytanie:** co dzieje się z działającym wątkiem, gdy `runtimePolicy` zmieni się między turami?
- **Tło:** `providerThreadLoadKey` w `apps/server/src/orchestration-v2/ProviderSessionManager.ts` zawiera całe `runtimePolicy`. Zmiana instrukcji zmieni klucz.
- **Kroki:**
  1. Tymczasowo dodaj do `runtimePolicy` pole z tekstem czytanym z pliku.
  2. W wątku Claude i w wątku Codex wykonaj turę, zmień plik, wykonaj kolejną turę.
  3. Zapisz: czy sesja wznawia się bez utraty historii, ile trwa pierwsza tura po zmianie, czy przepada cache promptu.
- **Decyzja:** jeśli wznowienie jest czyste, zostaje D4. Jeśli gubi kontekst albo jest wyraźnie wolne, przechodzimy na migawkę instrukcji zapisaną przy wątku.
- **Szacunek:** 0,5 dnia.
- **Wynik (częściowy):** `providerThreadLoadKey` serializuje całe `runtimePolicy`, więc zmiana instrukcji przeładowuje wątek u providera przy następnej turze (`resumeThread`). Na `Replay (dev)` tura po zmianie `INSTRUCTIONS.md` przechodzi i dostaje nowy blok. **Niezweryfikowane:** czas pierwszej tury, zachowanie historii i cache promptu u Claude i Codex (brak subskrypcji). Zostaje D4; potwierdzić na prawdziwych providerach przed E5.

### E0.3 Dostęp do domu projektu u każdego providera

- [ ] Status

- **Pytanie:** który provider przeczyta i zapisze plik w katalogu z `workspace.extraRoots`?
- **Tło:** `extraRoots` obsługują adaptery Claude, Codex (tylko `workspaceWrite`), ACP z Antigravity, Cursor, Muse i OpenCode (w wersji 2 przez regułę `external_directory`). `provider-pi` nie ma jej wcale. Obsługa w kodzie nie mówi jeszcze, czy agent dostanie zapis bez pytania o zgodę.
- **Kroki:** dla każdego providera z macierzy w [01-architektura.md](01-architektura.md) poproś agenta o odczyt i zapis pliku w katalogu spoza `cwd`, w trybie domyślnym i w pełnym dostępie.
- **Wynik:** tabela provider × odczyt × zapis × czy pyta o zgodę.
- **Decyzja:** providery bez zapisu korzystają wyłącznie z `t3_project_context`. Jeśli brakuje też odczytu, indeks i notatki muszą iść przez narzędzie.
- **Szacunek:** 0,5 dnia.
- **Wynik (częściowy):** dom projektu trafia do `workspace.extraRoots` każdego wątku projektu, więc adaptery obsługujące `extraRoots` dostają go tym samym mechanizmem co dodatkowe foldery. `provider-pi` nie obsługuje `extraRoots`, ale treść instrukcji dostaje w bloku przez plik sesji. **Niezweryfikowane:** tabela odczyt × zapis × zgoda na prawdziwych providerach; do zrobienia przed E2.

### E0.4 Jak podać indeks pamięci na starcie wątku

- [ ] Status

- **Pytanie:** czy indeks pamięci da się dołączyć do pierwszej tury wątku bez zmian w adapterach?
- **Tło:** `ProviderTurnStartService.ts` umie dokleić kontekst przed tekstem użytkownika (`inlineContextLength`), dziś używa tego przy przekazaniu wątku.
- **Kroki:**
  1. Sprawdź, czy ta droga nadaje się dla zwykłej pierwszej tury i jak klient pokazuje taki kontekst.
  2. Wariant zapasowy: w bloku projektu polecenie „przed pracą przeczytaj `memory/MEMORY.md`”.
  3. Porównaj oba warianty na 5 próbach: czy agent faktycznie korzysta z notatki.
- **Decyzja:** wybór mechanizmu dla D7.
- **Szacunek:** 0,5 dnia.
- **Wynik:** nie rozpoczęte. Dotyczy pamięci (E2) i wymaga prób na prawdziwym modelu; D7 czeka.

### E0.5 Limit kontekstu Codexa

- [ ] Status

- **Pytanie:** czy Codex przyjmie 16 000 znaków instrukcji podzielonych na wpisy po 3600 B?
- **Tło:** `buildCodexAdditionalContext` w `apps/server/src/provider/CodexDeveloperInstructions.ts` już dzieli instrukcje orkiestracji na numerowane wpisy. Nie wiadomo, czy istnieje limit łączny.
- **Kroki:** wyślij 5 wpisów po 3600 B z unikalnymi znacznikami i zapytaj model o każdy.
- **Decyzja:** jeśli limit łączny istnieje, Codex dostaje początek instrukcji i polecenie doczytania reszty z `INSTRUCTIONS.md`.
- **Szacunek:** razem z E0.2.
- **Wynik (częściowy):** E1.4 dzieli instrukcje na wpisy `t3_project_instructions_NN` po maks. 3600 B (test w `CodexDeveloperInstructions.test.ts`), a blok podaje ścieżkę `INSTRUCTIONS.md` do doczytania całości. **Niezweryfikowane:** czy Codex ma limit łączny (brak subskrypcji).
