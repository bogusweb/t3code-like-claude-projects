# E4. Overview

Cel: jeden widok projektu, który pokazuje, co wymaga uwagi, bez otwierania wątków po kolei. Szacunek: 4–5 dni. Zależy od E1; panel koordynatora zależy od E3.

Wzorzec z Claude Projects: panel obok rozmowy z wątkami w 6 grupach (Ready for review, Waiting on you, Working, Landing, Idle, Resolved), plikami projektu i zadaniami cyklicznymi.

Wzór kodu: `ProjectDashboard.tsx` z upstreamowego PR #46167 (596 linii, trasa `_chat.project-overview.$projectKey.tsx`). Nie da się go przenieść wprost: zależy od funkcji deployments z tego samego PR i od pomocników sidebaru, których na `5860bfc` już nie ma. Bierzemy układ strony, nie kod.

## Stan

E4.1–E4.4 zrobione. Poza tym etapem zostały elementy zależne od innych etapów; dojdą po ich scaleniu:

- panel pamięci i panel plików projektu (E2.4, E2.5),
- panel koordynatora i cel projektu w nagłówku (E3.1, E3.3).

Punkt rozszerzenia: kolumna paneli w `ProjectOverview.tsx` (kolejne `OverviewPanel` obok PR-ów i zadań cyklicznych).

## Tickety

### E4.1 Logika grup

- [x] Status

- **Cel:** czysta funkcja, która przypisuje wątek projektu do jednej z 6 grup.
- **Zmiany:** nowy `packages/client-runtime/src/state/projectOverview.ts`.
- **Kroki:**
  1. Wejście: `EnvironmentThreadShell`, status z `resolveThreadListRowStatus`, migawka PR, stan „settled”. Warunki grup są w [01-architektura.md](01-architektura.md).
  2. Kolejność sprawdzania: Resolved, Waiting on you, Working, Landing, Ready for review, Idle. Wątek trafia do pierwszej pasującej grupy.
  3. Subagenci i koordynator nie wchodzą do grup.
  4. Sortowanie w grupie przez istniejące `resolveThreadActivityTimestamp`.
- **Akceptacja:** każdy wątek projektu jest w dokładnie jednej grupie.
- **Dowód:** jeden test tabelaryczny obok pliku: wiersz na grupę plus wiersze graniczne (błąd z otwartym PR, PR zatwierdzony przy działającej turze).
- **Szacunek:** 1 dzień.

### E4.2 Strona Overview w web

- [x] Status

- **Cel:** strona projektu z grupami wątków i panelami kontekstu.
- **Zmiany:** nowa trasa `apps/web/src/routes/_chat.project-overview.$projectKey.tsx`; nowy `apps/web/src/components/ProjectOverview.tsx` na `WorkspacePageContainer` i `WorkspacePageHeader`.
- **Układ:**
  1. Nagłówek: nazwa projektu, cel (`goal` z E3.1), przyciski ustawień projektu i nowego wątku.
  2. Koordynator: ostatnia wiadomość i przejście do rozmowy; gdy go nie ma, przycisk włączenia z E3.3.
  3. Wątki w 6 grupach. Grupy puste są ukryte. Waiting on you jest pierwsza.
  4. Panele: otwarte PR-y (`usePullRequestList`), pamięć (lista z E2.4), pliki projektu (E2.5), zadania cykliczne projektu (filtr po `projectId`, link do `/settings/scheduled-tasks`).
- **Kroki:**
  1. Dane wątków z istniejącego `sidebarProjectGrouping.ts`; żadnych nowych subskrypcji.
  2. Starsze wątki „settled” są stronicowane (`olderSettledThreads.ts`). Grupa Resolved pokazuje załadowane i przycisk doładowania.
  3. Listy długie renderuj z limitem i przyciskiem „pokaż więcej”. Bez animacji ciągłych.
  4. Komponenty z `apps/web/src/components/ui` bez zmiany wyglądu, według [10_web-ui.md](../docs/internals/10_web-ui.md).
- **Akceptacja:** przejście skillem `test-t3-app` na projekcie z wątkami w co najmniej 4 grupach; zmiana stanu wątku przenosi go między grupami bez odświeżania strony.
- **Szacunek:** 2 dni.

### E4.3 Wejścia i powierzchnie

- [x] Status

- **Cel:** do Overview da się dojść z każdego miejsca, z którego użytkownik zaczyna.
- **Zmiany:** wiersz projektu w sidebarze, `CommandPalette.tsx`, skrót klawiszowy, link z ustawień projektu.
- **Kroki:**
  1. Trasa `/projects/$projectKey` dziś przekierowuje do ustawień projektu. Po tym tickecie prowadzi do Overview.
  2. Paleta poleceń: „Otwórz Overview projektu”. Skrót według wzorca w `apps/server/src/keybindings.ts`.
  3. Droga powrotna: z Overview do wątku i z wątku do Overview projektu.
- **Powierzchnie:** web i desktop tak. Mobile (`apps/mobile`, `apps/mobile-nitro`): bez Overview w tej wersji; logika z E4.1 leży w `client-runtime`, więc mobile może ją przejąć później. Tryby połączenia: lokalny, zdalny i tunel działają, bo strona czyta tylko dane już synchronizowane.
- **Akceptacja:** każde z czterech wejść otwiera Overview właściwego projektu, także przy kilku środowiskach.
- **Szacunek:** 0,5–1 dnia.

### E4.4 Tłumaczenia i dokumentacja użytkownika

- [x] Status

- **Cel:** tekst UI przetłumaczony, funkcja opisana.
- **Kroki:**
  1. `vp run i18n:generate` i `vp run i18n:check` według [14_i18n.md](../docs/internals/14_i18n.md).
  2. Nowa strona `docs/user/projects.md`: co robi projekt, jak zacząć, co jest nieoczywiste (pamięć należy do maszyny; limit wątków to prośba). Bez opisu przycisków.
  3. Dopisz odnośnik w `docs/user/README.md`.
- **Szacunek:** 0,5 dnia.
