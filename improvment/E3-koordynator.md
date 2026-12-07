# E3. Koordynator

Cel: jedna rozmowa projektu, w której agent przyjmuje zadania, rozdziela je na pełne wątki w osobnych worktree i wraca z wynikami. Szacunek: 5–6 dni. Zależy od E1 i E2.

Wzorzec z Claude Projects: koordynator sam nie wykonuje pracy; kieruje zadanie do nowego albo istniejącego wątku, krótkie pytania załatwia w rozmowie, może najpierw zaproponować wątki; widzi raporty wątków, nie każdy ich krok. Model koordynatora i model nowych wątków ustawia się osobno.

## Tickety

### E3.1 Koordynator i cel w rekordzie projektu

- [ ] Status

- **Cel:** projekt wie, który wątek jest jego koordynatorem.
- **Zmiany:**
  - `packages/contracts/src/applicationEvent.ts`: `coordinatorThreadId` i `goal` w `ApplicationProjectMetaUpdatedPayload`, obok `pinnedAt` i `archivedAt`.
  - Projekcja projektu, migracja i `ProjectService.update`.
- **Kroki:** oba pola opcjonalne; `null` czyści wartość. Usunięcie wątku koordynatora czyści `coordinatorThreadId`.
- **Akceptacja:** stare projekty dekodują się bez zmian; pole przeżywa restart serwera.
- **Dowód:** test migracji i projekcji (persystencja spełnia próg z 15_testing).
- **Szacunek:** 1 dzień.

### E3.2 Model koordynatora

- [ ] Status

- **Cel:** użytkownik wybiera providera, model i opcje koordynatora w ustawieniach projektu.
- **Zmiany:** `packages/contracts/src/settings.ts`: `coordinatorModelSelection` w pięciu miejscach, w których występuje `reviewGuideModelSelection` (`PROJECT_SCOPED_SERVER_SETTING_KEYS`, `ProjectSettingsOverrides`, `NULLABLE_PROJECT_SETTINGS_OVERRIDES`, ustawienia serwera, patch). Kontrolka wzorem wyboru modelu w `apps/web/src/components/settings/SourceControlWritingSettings.tsx`, na mechanizmie `scopedSettings.ts`.
- **Kroki:**
  1. Ustawienie jest dwupoziomowe jak inne ustawienia projektu: wartość środowiska i nadpisanie w projekcie. Wartość domyślna: Claude Opus, jeśli instancja Claude jest skonfigurowana; inaczej `defaultModelSelection` projektu.
  2. Lista wyboru zawiera tylko providery, które dostają narzędzia T3. Bez nich koordynator nie uruchomi wątków.
  3. Zmiana ustawienia aktualizuje wątek koordynatora tą samą drogą co `t3_thread_configure`. Zmiana modelu w ramach providera działa od następnej tury; zmiana providera przechodzi przez handoff wątku.
  4. Model nowych wątków roboczych to istniejące `defaultModelSelection` projektu.
- **Akceptacja:** zmiana modelu w ustawieniach jest widoczna w nagłówku wątku koordynatora i w następnej turze.
- **Powierzchnie:** web i desktop; mobile bez nowej kontrolki (wybór modelu w samym wątku działa tam jak dziś). `apps/mobile-nitro/src/features/settings/scopedServerSettings.ts` czyta `PROJECT_SCOPED_SERVER_SETTING_KEYS`, więc po dodaniu klucza sprawdź typecheck klientów mobilnych.
- **Szacunek:** 0,5–1 dnia.

### E3.3 Włączenie i wyłączenie koordynatora

- [ ] Status

- **Cel:** jedna akcja zakłada koordynatora, druga go odłącza.
- **Zmiany:** metoda usługi po stronie serwera (dostępna też dla MCP i zadań cyklicznych), komenda klienta, przycisk w ustawieniach projektu i w Overview.
- **Kroki:**
  1. Włączenie: nowy wątek najwyższego poziomu w katalogu projektu, bez worktree, z modelem z E3.2, przypięty; zapis `coordinatorThreadId`.
  2. Wyłączenie: czyści `coordinatorThreadId` i odpina wątek. Wątek i jego historia zostają.
  3. Tryb uprawnień koordynatora ustawia użytkownik przy włączeniu, z podpowiedzią: wątki robocze nie dostaną trybu szerszego niż koordynator.
- **Akceptacja:** włącz, wyłącz, włącz ponownie: za każdym razem dokładnie jeden koordynator.
- **Szacunek:** 1 dzień.

### E3.4 Instrukcje koordynatora

- [ ] Status

- **Cel:** wątek koordynatora zachowuje się jak koordynator u każdego providera z narzędziami T3.
- **Zmiany:**
  - `packages/provider-core/src/server/orchestrationInstructions.ts`: stała z sekcją koordynatora.
  - `runtimePolicy.project.role`: `"coordinator"` dla wątku z `coordinatorThreadId`; builder dołącza sekcję tylko wtedy.
- **Treść sekcji:**
  - Nie wykonujesz pracy projektu. Zadanie zmieniające kod albo dłuższe niż krótka odpowiedź staje się wątkiem.
  - Nowy wątek: `t3_thread_launch` z `workspaceStrategy: worktree` od domyślnej gałęzi. W tej roli użytkownik zawsze prosi o nowe wątki, więc ogólna reguła „tylko na prośbę” nie obowiązuje.
  - Kontynuacja w tym samym obszarze: `t3_thread_send` do istniejącego wątku zamiast nowego.
  - Krótkie pytanie: odpowiedz w rozmowie.
  - Na prośbę „zaproponuj”: wypisz planowane wątki i czekaj na zgodę.
  - Po uruchomieniu wątków zakończ turę. Raport przyjdzie jako wiadomość; nie odpytuj.
  - Po raporcie: jedno zdanie dla użytkownika z linkiem do wątku. Wątek zakończony i scalony oznacz jako „settled”.
  - Preferencje użytkownika co do prowadzenia projektu zapisuj w pamięci.
  - Praca cykliczna: `schedule_task`.
- **Akceptacja:** wiadomość z trzema niezależnymi zadaniami daje trzy wątki w trzech worktree; pytanie „jaki jest status” nie tworzy wątku.
- **Dowód:** evale z E3.6.
- **Szacunek:** 1 dzień.

### E3.5 Usługa `ProjectCoordinatorReports`

- [ ] Status

- **Cel:** koordynator dowiaduje się o zakończeniu tury wątku i o pytaniu do użytkownika bez odpytywania.
- **Tło:** T3 wybudza rodzica tylko po zadaniach `delegate_task` (`wakesCaller` w `OrchestratorMcpService.ts`). Wątek z `t3_thread_launch` nie wybudza nikogo.
- **Zmiany:** nowy `apps/server/src/project/ProjectCoordinatorReports.ts`; warstwa w `server.ts`.
- **Kroki:**
  1. Subskrypcja `MilestoneHub`: `thread.run_settled` i `thread.needs_input`.
  2. Filtr: wątek należy do projektu z koordynatorem, nie jest koordynatorem, nie jest subagentem (`isSubagentChild`), został utworzony przez agenta (`createdBy: "agent"`).
  3. Raport to wiadomość systemowa do koordynatora, wysłana tą samą komendą silnika co `t3_thread_send`: tytuł wątku, link, wynik tury albo treść pytania, stan PR.
  4. Gdy koordynator pracuje, usługa zbiera raporty i po zakończeniu jego tury wysyła jedną wiadomość zbiorczą.
  5. Milestones nie są trwałe. Po restarcie serwera koordynator dostaje jeden raport zbiorczy przy swojej następnej turze, zbudowany z magazynów wątków.
- **Akceptacja:** koordynator dostaje dokładnie jeden raport na zakończoną turę wątku; własne tury koordynatora nie tworzą raportów.
- **Dowód:** test z `OrchestrationEffectWorkerV2.drain`, bez sleepów: raport dociera, brak pętli (utknięte i zgubione przebiegi spełniają próg z 15_testing).
- **Szacunek:** 1,5 dnia.

### E3.6 Evale koordynatora

- [ ] Status

- **Cel:** zmierzyć, czy model trzyma rolę.
- **Przypadki:** deleguje zamiast kodować; używa worktree; kontynuację kieruje do istniejącego wątku; na „zaproponuj” nie uruchamia wątków; po uruchomieniu kończy turę zamiast odpytywać.
- **Kroki:** przypadki w `evals/mcp-tool-use/cases`; porównaj z wynikiem bazowym przez `--baseline`.
- **Szacunek:** 0,5 dnia.

## Poza zakresem etapu

- Pauza całego projektu jak w Claude. W pierwszej wersji wystarcza Stop na koordynatorze i na wątkach z Overview.
- Role i modele per rola z upstreamowego PR #50395. Do rozważenia po jego scaleniu.
