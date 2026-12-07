# Ryzyka i utrzymanie forka

Największe ryzyko to tempo upstreamu: 7.12.2026 `main` zmienił się co najmniej trzy razy w ciągu jednego dnia.

| Ryzyko                                           | Skutek                                                    | Zabezpieczenie                                                                                                              |
| ------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Konflikty przy rebase                            | Godziny pracy przy każdej synchronizacji                  | Nowa logika w nowych plikach; w kodzie upstreamu tylko punkty z [01-architektura.md](01-architektura.md); rebase co tydzień |
| Zmiana `buildRuntimeInstructions` albo adapterów | Blok projektu znika u części providerów                   | Jeden test w `runtimeInstructions.test.ts` i ręczna macierz z E5 po każdym rebase                                           |
| Nowy provider w upstreamie                       | Brak instrukcji projektu w nowym adapterze                | Adapter, który przekazuje `runtimePolicy` do buildera, działa sam; pozostałe wychwyci macierz z E5                          |
| Przeładowanie sesji po zmianie instrukcji        | Utrata cache promptu, wolniejsza pierwsza tura po zmianie | Pomiar w E0.2; plan B to migawka instrukcji przy wątku                                                                      |
| Provider bez dostępu do `extraRoots`             | Agent nie przeczyta ani nie zapisze pamięci plikami       | Narzędzie `t3_project_context` jako druga droga; sprawdzenie w E0.3                                                         |
| Agent nie czyta pamięci na starcie               | Pamięć istnieje, ale nie działa                           | Eval w E2; indeks podawany w pierwszej turze zamiast samego polecenia                                                       |
| Koordynator wybudzany zbyt często                | Zużycie limitów planu                                     | Raporty tylko z wątków utworzonych przez agenta; usługa skleja raporty, gdy koordynator pracuje                             |
| Pętla raportów                                   | Koordynator wybudza sam siebie                            | Usługa pomija koordynatora i subagentów; test w E3                                                                          |
| Kilka wątków naraz na jednej maszynie            | Zderzenia portów, cache, równoległe instalacje            | Skrypt setup worktree z `t3.json`; zasada w instrukcjach projektu; limit równoległości jako prośba (D15)                    |
| Utrata danych przy usuwaniu projektu             | Znika pamięć i pliki                                      | Usunięcie domu projektu tylko razem z rekordem projektu; test w E1; dialog potwierdzenia nazywa pamięć i pliki              |
| Koszt evali                                      | Evale wołają płatne modele                                | Jeden przypadek i jedna próbka na start; najtańszy model, który pokazuje różnicę                                            |
| Upstream doda własne projekty                    | Dublowanie funkcji                                        | Koordynator na istniejących narzędziach T3; przy dublowaniu przejść na wersję upstreamu                                     |
| Znak towarowy                                    | Publiczny fork nie może używać nazwy ani logo T3 Code     | Jeśli repo jest publiczne, zastosować [TRADEMARK.md](../TRADEMARK.md) przed udostępnieniem buildów                          |

## Rebase na upstream

1. `git fetch --depth=50 upstream main`, potem rebase brancha `t3code-projects`.
2. Konflikty rozwiązuj tylko w plikach z tabeli punktów zaczepienia. Konflikt gdzie indziej oznacza, że zmiana wyszła poza plan.
3. Po rebase: `vp run check:changed`, potem ręczna macierz providerów z [E5-utwardzenie.md](E5-utwardzenie.md).
4. Jeśli upstream przeniósł albo przemianował symbol z planu, popraw plan w tym samym commicie.
