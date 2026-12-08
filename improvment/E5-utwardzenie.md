# E5. Utwardzenie

Cel: potwierdzić, że projekt działa u każdego providera i przeżyje synchronizację z upstreamem. Szacunek: 2–3 dni. Zależy od E1–E4.

## Tickety

### E5.1 Macierz providerów

- [ ] Status (częściowo: kanały dostarczenia sprawdzone testami i na `Replay (dev)`; zachowanie prawdziwych modeli niesprawdzone)

- **Stan 8.12.2026:** w środowisku pracy nie ma subskrypcji ani kluczy API, więc żaden krok nie przeszedł na prawdziwym modelu. `Replay (dev)` odtwarza nagrane tury i nie podejmuje decyzji, więc sprawdza tylko drogę ACP (sesja, tura, UI), nie kroki 1–4. Kroki 2–5 po stronie serwera pokrywają testy narzędzia `t3_project_context` i `ProjectMemory`, krok 1 testy `runtimeInstructions` i `RuntimePolicy`. Tabela z oceną każdej komórki jest w opisie PR E5.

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

- [ ] Status (częściowo: włączanie, wyłączanie, usuwanie i odtwarzanie raportów po restarcie sprawdzone; przepływ z prawdziwymi modelami niesprawdzony)

- **Stan 8.12.2026:** kroki 1–3 wymagają modelu, który sam uruchamia wątki. Scenariusze (`scripts/scenarios`) nie mają modelu (zakaz `agent.act`), a `Replay (dev)` nie wywołuje narzędzi T3, więc scenariusz dla kroków 2–3 nie jest możliwy bez nagranego transkryptu z wywołaniami `t3_thread_launch`. Krok 4 sprawdzony: test `ProjectCoordinatorReports.test.ts` i restart dev servera (jeden raport przed restartem i po nim, bez duplikatu).

- **Cel:** pełny przepływ projektu od zadania do PR.
- **Kroki:**
  1. Koordynator na Claude i wątki na Codexie; potem odwrotnie.
  2. Trzy zadania w jednej wiadomości, w tym jedno, które kończy się PR.
  3. Sprawdź: trzy worktree, raport po każdym wątku, brak odpytywania, wątek z PR sam obserwuje PR, Overview pokazuje właściwe grupy.
  4. Restart serwera w trakcie pracy wątków: koordynator dostaje raport zbiorczy.
- **Dowód:** scenariusz w `scripts/scenarios` na providerze `Replay (dev)` dla kroków 2–3 (`vp run scenarios:prove`); przebieg na prawdziwych providerach opisany w PR.
- **Szacunek:** 1 dzień.

### E5.3 Stany odwrotne

- [x] Status

- **Zrobione:** usunięcie wątku koordynatora wysyła teraz aktualizację projektu (`coordinatorThreadId: null`), więc podłączeni klienci od razu pokazują „Enable coordinator”; wcześniej link znikał tylko po stronie serwera. Dialog usuwania projektu na web i mobile mówi, że instrukcje, pamięć i pliki projektu znikają, a folder na dysku zostaje. Pozostałe pary (włącz/wyłącz koordynatora, zapis/usunięcie notatki, archiwizacja/przywrócenie projektu z zachowanym domem) sprawdzone w aplikacji na `Replay (dev)`.

- **Cel:** każda droga w jedną stronę ma drogę powrotną.
- **Lista:** włączenie i wyłączenie koordynatora; zapis i usunięcie notatki; archiwizacja i przywrócenie projektu (dom projektu zostaje); usunięcie projektu (dom znika, dialog to mówi); usunięcie wątku koordynatora (projekt wraca do stanu bez koordynatora).
- **Szacunek:** 0,5 dnia.

### E5.4 Dokumentacja wewnętrzna

- [x] Status

- **Cel:** zapisać tylko to, czego nie widać w kodzie.
- **Kroki:** jeden akapit w [03_providers.md](../docs/internals/03_providers.md): kontekst projektu idzie przez `runtimePolicy`, więc wszystko, co się w nim zmienia, przeładowuje wątek providera. Nic więcej, zgodnie z zasadami dokumentacji w AGENTS.md.
- **Szacunek:** razem z E5.3.

### E5.5 Rebase i kontrola końcowa

- [ ] Status (częściowo: próba synchronizacji i `check:changed` zrobione; rebase i macierz na prawdziwych providerach czekają)

- **Próba 8.12.2026:** `git merge-tree` brancha `t3code-projects` z `upstream/main` (`3f8d8961`, 29 commitów po `5860bfc`). 39 plików zmienionych po obu stronach, 3 konflikty, wszystkie mechaniczne:
  - `apps/server/src/mcp/toolkits/project/handlers.ts`: fork dodaje pomocnicze funkcje `t3_project_context` w tym samym miejscu, w którym upstream dodaje `launchesThread`. Zostawić oba bloki.
  - `apps/server/src/provider/agentContextBudget.json`: licznik bajtów listy narzędzi MCP. Wygenerować na nowo po scaleniu.
  - `apps/web/src/contextMenuFallback.ts`: ikona `layout-dashboard` (Overview) obok nowej ikony `ungroup` z upstreamu. Zostawić obie.
- Dwa ostatnie pliki nie są w tabeli punktów zaczepienia z [01-architektura.md](01-architektura.md); konflikt wynika z sąsiednich wstawień, nie z wyjścia poza plan.
- Rebase nie jest zrobiony: wymaga nadpisania historii `t3code-projects` (force push), więc to osobna decyzja właściciela. Commit bazowy w README zostaje `5860bfc`.

- **Kroki:**
  1. Rebase na aktualny `upstream/main` według [03-ryzyka.md](03-ryzyka.md).
  2. `vp run check:changed`.
  3. Powtórz E5.1 dla Claude, Codexa i jednego providera ACP.
  4. Zaktualizuj commit bazowy w [README.md](README.md).
- **Szacunek:** 0,5 dnia.
