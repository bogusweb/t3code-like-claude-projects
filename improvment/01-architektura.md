# Architektura

Projekt dostaje katalog domowy poza repo. Serwer czyta z niego instrukcje i wkłada je do polityki uruchomieniowej wątku, a istniejące adaptery dostarczają je providerom.

## Pojęcia

| Pojęcie        | Znaczenie                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| Projekt        | Jak w [glosariuszu](../docs/internals/00_glossary.md): rekord lokalny dla środowiska, zakorzeniony w katalogu |
| Dom projektu   | Nowy katalog `<stateDir>/projects/<projectId>/` na maszynie środowiska                                        |
| Wątek projektu | Każdy wątek najwyższego poziomu w projekcie                                                                   |
| Subagent       | Dziecko `delegate_task` albo natywny subagent providera; nie jest wątkiem projektu                            |
| Koordynator    | Wątek projektu wskazany w rekordzie projektu polem `coordinatorThreadId`                                      |

## Dom projektu

```
<stateDir>/projects/<projectId>/
  INSTRUCTIONS.md        instrukcje projektu, do 16 000 znaków
  memory/
    MEMORY.md            indeks, generuje go serwer
    <slug>.md            notatka: tytuł, jednozdaniowy opis, treść
  files/                 materiały użytkownika i wyniki wątków
```

`stateDir` pochodzi z `ServerConfig` w `apps/server/src/config.ts`, obok `worktreesDir` i `attachmentsDir`. Dom projektu trafia do wątku jako dodatkowy katalog przez `workspace.extraRoots`, czyli tym samym mechanizmem co foldery projektów wielorepozytoryjnych.

## Przepływ kontekstu

```mermaid
flowchart TD
  H["Dom projektu<br/>INSTRUCTIONS.md, memory/, files/"] --> RP["RuntimePolicyV2.resolve<br/>runtimePolicy.project i extraRoots"]
  RP --> B["buildRuntimeInstructions<br/>blok project_context"]
  B --> A1["ACP, fx, Kiro, Antigravity, Muse,<br/>Cursor, Grok, OpenCode"]
  RP --> A2["Claude<br/>systemPrompt.append"]
  RP --> A3["Codex<br/>wpisy additionalContext"]
  RP --> A4["Pi<br/>rozszerzenie i plik"]
```

1. `RuntimePolicyV2.resolve` w `apps/server/src/orchestration-v2/RuntimePolicy.ts` już dziś pobiera foldery wątku z `WorkspaceFolders.forThread`. Tu dochodzi odczyt domu projektu.
2. `ProviderAdapterV2RuntimePolicy` w `packages/provider-core/src/server/ProviderAdapter.ts` dostaje pole `project`.
3. `buildRuntimeInstructions` w `packages/provider-core/src/server/runtimeInstructions.ts` renderuje blok projektu obok istniejącego `buildWorkspaceInstructions`.

Wzorem jest lista folderów wątku wielofolderowego: ta sama droga, od `RuntimePolicy.ts` po każdy adapter.

## Macierz providerów

Stan na `5860bfc`. „Automatycznie” oznacza, że adapter przekazuje całe `runtimePolicy` do `buildRuntimeInstructions` i nie wymaga zmian.

| Provider                 | Adapter                                           | Kanał instrukcji                                    | Zmiana w E1                                        | `extraRoots`                            |
| ------------------------ | ------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------- | --------------------------------------- |
| Claude                   | `ClaudeAdapterV2`                                 | `systemPrompt.append`, stały na sesję               | Przekazać `project` obok `cwd` i `workspace`       | Tak                                     |
| Codex                    | `CodexAdapterV2`, `CodexDeveloperInstructions.ts` | Wpisy `additionalContext`, każdy do ok. 4000 B      | Nowe numerowane wpisy, każdy do 3600 B             | Tak, w `workspaceWrite`                 |
| ACP z rejestru, fx, Kiro | `makeAcpAdapterV2`                                | Prefiks promptu; ponownie po kompakcji i po zmianie | Automatycznie                                      | Tak                                     |
| Antigravity              | `AntigravityAdapterV2` na `makeAcpAdapterV2`      | Jak ACP                                             | Automatycznie                                      | Tak                                     |
| Muse                     | `provider-muse`                                   | Część wiadomości tury                               | Automatycznie                                      | Tak                                     |
| Cursor, Grok Build       | `provider-cursor`                                 | Prefiks promptu; ponownie po zmianie                | Automatycznie                                      | Tak                                     |
| OpenCode 2               | `provider-opencode` v2                            | Wpis instrukcji sesji; aktualizowany po zmianie     | Automatycznie                                      | Tak, z regułą `external_directory`      |
| Pi                       | `provider-pi`, `mcpExtensionSource.ts`            | Rozszerzenie dopisuje tekst w `before_agent_start`  | Ręcznie: ścieżka do pliku w zmiennej środowiskowej | Brak w adapterze; do sprawdzenia w E0.3 |

Narzędzia T3 (MCP) bywają niedostępne w trakcie sesji. Adaptery mają na to flagi (`hasT3Mcp`, `mcpAvailable`) i tura działa dalej. Dlatego instrukcje nie mogą zależeć od MCP, a pamięć musi dać się czytać zwykłymi narzędziami plikowymi.

## Koordynator i wątki

```mermaid
sequenceDiagram
  participant U as Użytkownik
  participant K as Koordynator
  participant W as Wątek projektu
  participant R as ProjectCoordinatorReports
  U->>K: zadanie
  K->>W: t3_thread_launch z worktree
  W-->>R: thread.run_settled albo thread.needs_input
  R->>K: wiadomość systemowa z wynikiem
  K->>U: podsumowanie
```

- Koordynator uruchamia pełne wątki przez `t3_thread_launch` z `workspaceStrategy: worktree`. Do działającego wątku pisze przez `t3_thread_send`.
- `delegate_task` zostaje dla subagentów wewnątrz wątku, tak jak w Claude wątek może mieć własnych subagentów.
- T3 wybudza rodzica tylko po zadaniach `delegate_task` (`wakesCaller` w `apps/server/src/mcp/OrchestratorMcpService.ts`). Dla wątków z `t3_thread_launch` potrzebna jest nowa, mała usługa `ProjectCoordinatorReports` na `MilestoneHub`.

## Overview

Klient ma już wszystkie dane: `EnvironmentThreadShell`, status z `resolveThreadListRowStatus` w `packages/client-runtime/src/state/threadStatus.ts`, migawkę PR (`state`, `reviewDecision`, `checksState`) i stan „settled”. Grupy to czysta funkcja nad tymi danymi, bez nowego stanu na serwerze.

| Grupa            | Warunek                                                               |
| ---------------- | --------------------------------------------------------------------- |
| Waiting on you   | Status `approval`, `input`, `request`, `failed` albo `limited`        |
| Working          | Status `preparing`, `working` albo `waiting`                          |
| Ready for review | Status `ready` i otwarty PR bez zatwierdzenia                         |
| Landing          | Otwarty PR z `reviewDecision` zatwierdzonym                           |
| Idle             | Status `ready`, bez otwartego PR, wątek nie jest „settled”            |
| Resolved         | Wątek „settled” (ręcznie, po merge'u albo po N dniach bez aktywności) |

## Punkty zaczepienia w kodzie upstreamu

Im mniej tych miejsc, tym tańszy rebase. Cała nowa logika żyje w nowych plikach.

| Plik upstreamu                                                             | Zmiana                                                  | Etap  |
| -------------------------------------------------------------------------- | ------------------------------------------------------- | ----- |
| `apps/server/src/config.ts`                                                | Ścieżka `projectHomesDir`                               | E1    |
| `apps/server/src/orchestration-v2/RuntimePolicy.ts`                        | `project` i dom projektu w `extraRoots`                 | E1    |
| `packages/provider-core/src/server/ProviderAdapter.ts`                     | Pole `project` w `ProviderAdapterV2RuntimePolicy`       | E1    |
| `packages/provider-core/src/server/runtimeInstructions.ts`                 | Render bloku projektu                                   | E1    |
| `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`             | Przekazanie `project` do buildera                       | E1    |
| `apps/server/src/provider/CodexDeveloperInstructions.ts`                   | Wpisy z instrukcjami projektu                           | E1    |
| `packages/provider-pi/src/server/mcpExtensionSource.ts`, `mcpInjection.ts` | Odczyt bloku z pliku                                    | E1    |
| `apps/server/src/mcp/toolkits/project/tools.ts`, `handlers.ts`             | Narzędzie `t3_project_context`                          | E2    |
| `apps/server/src/project/ProjectService.ts`                                | Sprzątanie domu projektu przy usunięciu projektu        | E1    |
| `packages/contracts/src/applicationEvent.ts`                               | `coordinatorThreadId` i `goal` w `project.meta-updated` | E3    |
| `packages/contracts/src/settings.ts`                                       | `coordinatorModelSelection`                             | E3    |
| `packages/provider-core/src/server/orchestrationInstructions.ts`           | Sekcja instrukcji koordynatora                          | E3    |
| `apps/server/src/server.ts`                                                | Warstwy nowych usług                                    | E1–E3 |
| `apps/web/src/routes/`, `apps/web/src/components/settings/`                | Trasa Overview, panele ustawień projektu                | E1–E4 |

Nowe pliki: `apps/server/src/project/ProjectHome.ts`, `ProjectContext.ts`, `ProjectMemory.ts`, `ProjectCoordinatorReports.ts`, `packages/client-runtime/src/state/projectOverview.ts`, `apps/web/src/components/ProjectOverview.tsx`.

## Pułapki sprawdzone w kodzie

1. **`providerThreadLoadKey`** w `apps/server/src/orchestration-v2/ProviderSessionManager.ts` zawiera całe `runtimePolicy`. Każda zmiana pola `project` między turami przeładuje wątek providera. Dlatego do `runtimePolicy` trafiają tylko instrukcje, które zmieniają się rzadko, a indeks pamięci nie. Koszt przeładowania mierzy ticket E0.2.
2. **Milestones żyją tylko w pamięci procesu** (komentarz w `packages/contracts/src/milestones.ts`). Nadają się na sygnał, nie na źródło stanu.
3. **Subagent to nie wątek.** Dziecko `delegate_task` nie obserwuje własnego PR, zatrzymuje się razem z rodzicem, jest wyciszone w milestones (`isSubagentChild`) i pomijane przez `t3_thread_search`.
4. **Odroczone narzędzia.** Część harnessów widzi rodzinę `t3_project_*` dopiero przez `tool_search`. Blok projektu musi nazwać narzędzie i powiedzieć, jak je znaleźć.
5. **Budżet transferu.** Synchronizacja ustawień podlega budżetom z [16_performance-regressions.md](../docs/internals/16_performance-regressions.md). Tekst do 16 000 znaków nie może trafić do ustawień, dlatego instrukcje są plikiem.
6. **Tryby uprawnień.** `t3_thread_launch` nie nada wątkowi trybu szerszego niż ma wywołujący. Koordynator musi działać w trybie, którego potrzebują jego wątki.
7. **PR #46167 nie nakłada się na bieżący kod.** Jego `ProjectDashboard.tsx` (596 linii) zależy od funkcji deployments z tego samego PR i od pomocników sidebaru, których w `5860bfc` już nie ma. Służy jako wzór, nie jako cherry-pick.
