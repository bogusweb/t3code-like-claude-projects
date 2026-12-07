# E5. Utwardzenie

Cel: potwierdzić, że projekt działa u każdego providera i przeżyje synchronizację z upstreamem. Szacunek: 2–3 dni. Zależy od E1–E4.

## Tickety

### E5.1 Macierz providerów

- [ ] Status

- **Cel:** jeden przebieg tych samych pięciu kroków u każdego providera z [01-architektura.md](01-architektura.md).
- **Kroki dla każdego providera:**
  1. Nowy wątek odpowiada treścią instrukcji projektu na pytanie kontrolne.
  2. Wątek zapisuje notatkę na prośbę „zapamiętaj”.
  3. Drugi wątek korzysta z tej notatki bez podpowiedzi.
  4. Wątek zapisuje plik w `files/` i drugi wątek go czyta.
  5. Subagent wątku nie może zapisać notatki.
- **Wynik:** tabela provider × krok w opisie PR, z modelem i datą. Pole „nie wspiera” jest dopuszczalne, jeśli ma powód i wpis w `docs/user/projects.md`.
- **Szacunek:** 1 dzień.

### E5.2 Koordynator na dwóch providerach

- [ ] Status

- **Cel:** pełny przepływ projektu od zadania do PR.
- **Kroki:**
  1. Koordynator na Claude i wątki na Codexie; potem odwrotnie.
  2. Trzy zadania w jednej wiadomości, w tym jedno, które kończy się PR.
  3. Sprawdź: trzy worktree, raport po każdym wątku, brak odpytywania, wątek z PR sam obserwuje PR, Overview pokazuje właściwe grupy.
  4. Restart serwera w trakcie pracy wątków: koordynator dostaje raport zbiorczy.
- **Dowód:** scenariusz w `scripts/scenarios` na providerze `Replay (dev)` dla kroków 2–3 (`vp run scenarios:prove`); przebieg na prawdziwych providerach opisany w PR.
- **Szacunek:** 1 dzień.

### E5.3 Stany odwrotne

- [ ] Status

- **Cel:** każda droga w jedną stronę ma drogę powrotną.
- **Lista:** włączenie i wyłączenie koordynatora; zapis i usunięcie notatki; archiwizacja i przywrócenie projektu (dom projektu zostaje); usunięcie projektu (dom znika, dialog to mówi); usunięcie wątku koordynatora (projekt wraca do stanu bez koordynatora).
- **Szacunek:** 0,5 dnia.

### E5.4 Dokumentacja wewnętrzna

- [ ] Status

- **Cel:** zapisać tylko to, czego nie widać w kodzie.
- **Kroki:** jeden akapit w [03_providers.md](../docs/internals/03_providers.md): kontekst projektu idzie przez `runtimePolicy`, więc wszystko, co się w nim zmienia, przeładowuje wątek providera. Nic więcej, zgodnie z zasadami dokumentacji w AGENTS.md.
- **Szacunek:** razem z E5.3.

### E5.5 Rebase i kontrola końcowa

- [ ] Status

- **Kroki:**
  1. Rebase na aktualny `upstream/main` według [03-ryzyka.md](03-ryzyka.md).
  2. `vp run check:changed`.
  3. Powtórz E5.1 dla Claude, Codexa i jednego providera ACP.
  4. Zaktualizuj commit bazowy w [README.md](README.md).
- **Szacunek:** 0,5 dnia.
