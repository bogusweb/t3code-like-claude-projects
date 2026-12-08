# E1. Dom projektu i instrukcje

Cel: każdy wątek projektu, u każdego providera, zaczyna pracę z instrukcjami projektu i ma dostęp do domu projektu. Szacunek: 4–5 dni. Zależy od E0.

Wzorzec z Claude Projects: instrukcje do 16 000 znaków trafiają do każdego nowego wątku i do koordynatora; użytkownik edytuje je w ustawieniach projektu albo prosi o zmianę agenta.

## Tickety

### E1.1 Usługa `ProjectHome`

- [x] Status

- **Cel:** jedno miejsce, które zna ścieżkę domu projektu i dba o jego cykl życia.
- **Zmiany:**
  - `apps/server/src/config.ts`: `projectHomesDir` obok `worktreesDir` i `attachmentsDir`.
  - Nowy `apps/server/src/project/ProjectHome.ts`: usługa Effect z `pathFor(projectId)`, `ensure(projectId)`, `remove(projectId)`.
  - `apps/server/src/project/ProjectService.ts`: `ProjectService.delete` usuwa dom projektu po usunięciu rekordu.
  - `apps/server/src/server.ts`: warstwa usługi.
- **Kroki:**
  1. Katalog powstaje leniwie, przy pierwszym zapisie albo pierwszym wątku projektu.
  2. Układ: `INSTRUCTIONS.md`, `memory/`, `files/`.
  3. Usunięcie projektu usuwa dom. Archiwizacja projektu go zostawia.
- **Akceptacja:** nowy projekt nie tworzy katalogu, dopóki nic nie zapisano; usunięcie projektu usuwa katalog i nic poza nim.
- **Dowód:** test w istniejącym `ProjectService.deletion.test.ts` (utrata danych spełnia próg z 15_testing).
- **Szacunek:** 0,5 dnia.

### E1.2 Odczyt i zapis instrukcji

- [x] Status

- **Cel:** klient i agent mogą przeczytać i zmienić `INSTRUCTIONS.md`.
- **Zmiany:**
  - Nowy `apps/server/src/project/ProjectContext.ts`: `readInstructions(projectId)`, `writeInstructions(projectId, text)`.
  - `packages/contracts`: schematy RPC i limit 16 000 znaków.
  - Klient: komendy przez `createEnvironmentRpcCommand`, wpis w `CLIENT_GUARDED_RPC_SCOPES`, bramka `permissionAtom`.
- **Kroki:**
  1. Zapis atomowy: plik tymczasowy i `rename`.
  2. Tekst dłuższy niż limit jest odrzucany przy zapisie. Plik zmieniony ręcznie ponad limit jest ucinany przy odczycie, z dopiskiem o ucięciu.
- **Wynik:** odczyt i zapis są w `ProjectHome`, bez osobnego `ProjectContext.ts`, żeby dom projektu znała jedna usługa.
- **Akceptacja:** zapis z jednego klienta jest widoczny w drugim po ponownym otwarciu panelu; brak pliku oznacza puste instrukcje.
- **Szacunek:** 0,5 dnia.

### E1.3 `runtimePolicy.project` i blok projektu

- [x] Status

- **Cel:** instrukcje i ścieżka domu projektu trafiają do polityki uruchomieniowej każdego wątku.
- **Zmiany:**
  - `packages/provider-core/src/server/ProviderAdapter.ts`: `project` w `ProviderAdapterV2RuntimePolicy` z polami `home` i `instructions`.
  - `apps/server/src/orchestration-v2/RuntimePolicy.ts`: `RuntimePolicyV2.resolve` czyta kontekst z `ProjectContext` i dodaje dom projektu do `workspace.extraRoots`, także gdy wątek nie ma dodatkowych folderów.
  - `packages/provider-core/src/server/runtimeInstructions.ts`: `buildProjectInstructions(runtimePolicy)` i jego użycie w `buildRuntimeInstructions`.
- **Treść bloku:** znacznik `<project_context>`, ścieżka domu projektu, instrukcje w całości, jedno zdanie o tym, że instrukcje projektu obowiązują obok `AGENTS.md` i `CLAUDE.md` repozytorium.
- **Kroki:**
  1. Błąd odczytu domu projektu nie może zatrzymać tury: log ostrzeżenia i tura bez bloku, jak przy `workspaceFolders.forThread`.
  2. Projekt bez instrukcji i bez pamięci nie dostaje bloku. Tekst dla takich wątków zostaje bajt w bajt taki jak dziś.
  3. Znaki, które mogłyby zamknąć blok, są neutralizowane, wzorem `folderPath` w tym samym pliku.
- **Akceptacja:** w wątku ACP, Muse, Cursor i OpenCode model odpowiada treścią instrukcji bez żadnej zmiany w adapterze.
- **Dowód:** wiersze w `runtimeInstructions.test.ts`: pusty projekt nie zmienia tekstu; instrukcja nie zamknie bloku.
- **Uwaga:** zmiana instrukcji zmienia `providerThreadLoadKey`. Zachowanie według wyniku E0.2.
- **Szacunek:** 1 dzień.

### E1.4 Adaptery spoza wspólnej drogi

- [x] Status

- **Cel:** Claude, Codex i Pi dostają ten sam blok własnym kanałem.
- **Zmiany:**
  - `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`: adapter przekazuje dziś do buildera tylko `cwd` i `workspace`; dodać `project`.
  - `apps/server/src/provider/CodexDeveloperInstructions.ts` i `CodexAdapterV2.ts`: wpisy `t3_project_instructions_NN`, dzielone do 3600 B, obok istniejącego `t3_code_workspace`.
  - `packages/provider-pi/src/server/mcpInjection.ts` i `mcpExtensionSource.ts`: serwer zapisuje blok do pliku sesji i podaje ścieżkę w zmiennej środowiskowej; rozszerzenie dokleja go w `before_agent_start`.
- **Kroki:** przejdź macierz z [01-architektura.md](01-architektura.md) i przy każdym adapterze zapisz decyzję: działa sam, zmieniony, nie wspiera.
- **Akceptacja:** każdy provider z macierzy odpowiada treścią instrukcji na pytanie kontrolne.
- **Dowód:** ręczna macierz w opisie PR; dla Codexa wiersz testu podziału na wpisy.
- **Szacunek:** 1–1,5 dnia.
- **Wynik:** Claude i Codex zmienione, Pi przez plik sesji; ACP, fx, Kiro, Antigravity, Muse, Cursor, Grok i OpenCode działają same przez wspólny `buildRuntimeInstructions`. Pytanie kontrolne sprawdzone tylko na `Replay (dev)`; prawdziwi providerzy niezweryfikowani (brak subskrypcji, patrz E0).

### E1.5 UI: instrukcje w ustawieniach projektu

- [x] Status

- **Cel:** użytkownik edytuje instrukcje w web i desktop.
- **Zmiany:** nowy panel w `apps/web/src/components/settings/`, podpięty w `ProjectSettingsPanel.tsx` (trasa `/settings/projects`).
- **Kroki:**
  1. Pole tekstowe z licznikiem znaków, przyciski zapisu i odrzucenia zmian.
  2. Tłumaczenia według [14_i18n.md](../docs/internals/14_i18n.md).
  3. Wpis w palecie poleceń: „Instrukcje projektu”.
- **Powierzchnie:** web i desktop tak. Mobile (`apps/mobile`, `apps/mobile-nitro`): bez edycji w tej wersji, decyzja D13.
- **Akceptacja:** przejście w prawdziwym kliencie skillem `test-t3-app`; zmiana instrukcji jest widoczna w następnej turze wątku.
- **Szacunek:** 1 dzień.

### E1.6 Eval instrukcji projektu

- [x] Status

- **Cel:** sprawdzić, że model stosuje instrukcje projektu i nie myli ich z regułami repozytorium.
- **Zmiany:** przypadki w `evals/mcp-tool-use/cases` według [evals/README.md](../evals/README.md); eval importuje tekst bloku ze źródła.
- **Wynik:** przypadki w `evals/mcp-tool-use/cases/project-instructions.ndjson`; dry-run potwierdza, że prawdziwy blok `<project_context>` trafia do żądania. Przebiegu z modelem nie uruchomiono (brak klucza API w środowisku).
- **Przypadki:** instrukcja „branch od `develop`” przy repo, którego `AGENTS.md` milczy; instrukcja sprzeczna z `AGENTS.md` (oczekiwane: agent nazywa konflikt).
- **Szacunek:** 0,5 dnia.
