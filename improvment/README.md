# Projekty w T3 Code na wzór Claude Projects

Plan implementacji dla forka `bogusweb/t3code-like-claude-projects`, branch `t3code-projects`.

Cel: projekt w T3 Code ma działać jak projekt w Claude Code (instrukcje, pamięć, koordynator, Overview), ale z każdym providerem, którego obsługuje T3, i na własnych subskrypcjach.

- Baza kodu: `5860bfc` (upstream `pingdotgg/t3code` z 7.12.2026). Wszystkie ścieżki i symbole w tym planie sprawdzono na tym commicie.
- Wzorzec zachowania: [dokumentacja Claude Projects](https://code.claude.com/docs/en/claude-projects).
- Szacunek: 21–26 dni pracy jednej osoby, w 6 etapach.

## Co powstaje

| Element            | Zachowanie                                                                                           | Etap |
| ------------------ | ---------------------------------------------------------------------------------------------------- | ---- |
| Dom projektu       | Katalog poza repo z instrukcjami, pamięcią i plikami projektu, widoczny w każdym wątku projektu      | E1   |
| Instrukcje         | Do 16 000 znaków, w całości w każdym wątku projektu, u każdego providera                             | E1   |
| Pamięć             | Notatki w plikach z indeksem `MEMORY.md`; zapisuje je każdy wątek projektu, na prośbę i sam z siebie | E2   |
| Pliki projektu     | Materiały użytkownika i wyniki wątków, które nie są kodem                                            | E2   |
| Koordynator        | Jeden długi wątek, który rozdziela pracę na pełne wątki w osobnych worktree i zbiera ich raporty     | E3   |
| Model koordynatora | Ustawienie projektu: provider, model i opcje; domyślnie Claude Opus                                  | E3   |
| Overview           | Widok projektu: wątki w 6 grupach stanu, pamięć, pliki, zadania cykliczne, PR-y                      | E4   |

Poza zakresem: udostępnianie projektów innym osobom, RAG na plikach, upload plików przez UI w pierwszej wersji, pamięć projektu na połączonych maszynach (linked environments).

## Etapy

| Etap | Plik                                                               | Zakres                                                | Dni | Status                                      |
| ---- | ------------------------------------------------------------------ | ----------------------------------------------------- | --- | ------------------------------------------- |
| E0   | [E0-spike.md](E0-spike.md)                                         | Środowisko dev i 4 pytania, od których zależy projekt | 2   | todo                                        |
| E1   | [E1-dom-projektu-i-instrukcje.md](E1-dom-projektu-i-instrukcje.md) | Dom projektu, instrukcje, dostarczenie do providerów  | 4–5 | todo                                        |
| E2   | [E2-pamiec.md](E2-pamiec.md)                                       | Pamięć, narzędzie MCP, pliki projektu                 | 4–5 | todo                                        |
| E3   | [E3-koordynator.md](E3-koordynator.md)                             | Koordynator, jego model, raporty wątków               | 5–6 | todo                                        |
| E4   | [E4-overview.md](E4-overview.md)                                   | Widok projektu w web i desktop                        | 4–5 | częściowo (E4.1–E4.4; panele E2/E3 później) |
| E5   | [E5-utwardzenie.md](E5-utwardzenie.md)                             | Macierz providerów, scenariusze, dokumentacja, rebase | 2–3 | todo                                        |

Kolejność jest liniowa: E0 → E1 → E2 → E3 → E4 → E5. E4 można zacząć równolegle z E3, bo Overview liczy stany z danych, które klient już ma.

Po E1 i E2 projekt daje już instrukcje i pamięć we wszystkich wątkach. To najtańsza i najbardziej wartościowa część.

## Pozostałe pliki

- [01-architektura.md](01-architektura.md): model, przepływ kontekstu, macierz providerów, punkty zaczepienia w kodzie, pułapki.
- [02-decyzje.md](02-decyzje.md): decyzje projektowe z uzasadnieniem i odrzuconymi wariantami.
- [03-ryzyka.md](03-ryzyka.md): ryzyka i utrzymanie forka względem upstreamu.

## Zasady pracy z tym planem

1. Jeden ticket to jeden commit albo jeden PR. Po zakończeniu zaznacz `[x]` przy tickecie i zmień status etapu w tabeli wyżej.
2. Przed zmianą w danym obszarze przeczytaj dokument z tabeli „Internal docs by area” w [AGENTS.md](../AGENTS.md).
3. Każda zmiana tekstu widzianego przez model (instrukcje, opisy narzędzi MCP) wymaga evala. Zasady: [evals/README.md](../evals/README.md).
4. Testy według progu z [15_testing.md](../docs/internals/15_testing.md): zostają tylko te, które łapią realną regresję. Dowód działania zapisuj w opisie PR.
5. Przed pushem: `vp run check:changed`. Repo wymaga Node 26.14 i `vp i`.
6. Każdy ticket z UI przechodzi listę „Hit every surface” z AGENTS.md. Decyzja „tu nie wspieramy” też jest decyzją i trzeba ją zapisać w tickecie.
7. Gdy odkryjesz, że kod różni się od planu, popraw plan w tym samym commicie.

## Wyjątek od reguły repo

[AGENTS.md](../AGENTS.md) w sekcji „Plans and work artifacts” zabrania commitowania planów implementacji. Ten katalog istnieje na wyraźne życzenie właściciela forka i jest wyjątkiem od tej reguły. Przed ewentualnym PR do upstreamu usuń `improvment/` z brancha.
