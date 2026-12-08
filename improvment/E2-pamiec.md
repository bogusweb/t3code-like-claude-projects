# E2. Pamięć i pliki projektu

Cel: decyzje, wymagania i pułapki zapisane w jednym wątku są dostępne w każdym następnym wątku projektu, u każdego providera. Szacunek: 4–5 dni. Zależy od E1.

Wzorzec z Claude Projects: notatki jako pliki przy projekcie, indeks `MEMORY.md` czytany na starcie wątku, pozostałe pliki otwierane w razie potrzeby. Zapamiętać może rozmowa projektu i każdy wątek, na prośbę albo z własnej inicjatywy. Użytkownik czyta i usuwa notatki w ustawieniach projektu.

## Format notatki

```
memory/<slug>.md

# Tytuł notatki
> Jedno zdanie: czego dotyczy notatka i kiedy ją przeczytać.

Treść.
```

`MEMORY.md` to lista `- [Tytuł](<slug>.md): opis`. Generuje ją serwer z nagłówków notatek; agenci jej nie edytują.

## Tickety

### E2.1 Usługa `ProjectMemory`

- [x] Status

- **Cel:** jedna usługa do listy, odczytu, zapisu i usuwania notatek.
- **Zmiany:** nowy `apps/server/src/project/ProjectMemory.ts`; kontrakty w `packages/contracts`.
- **Kroki:**
  1. `list`, `read`, `save`, `remove`, `renderIndex`. Zapis atomowy przez plik tymczasowy i `rename`.
  2. `save` i `remove` od razu przebudowują `MEMORY.md`. `list` czyta katalog, więc widzi też pliki zapisane przez agenta bezpośrednio.
  3. Slug z tytułu: małe litery, cyfry i myślniki. Zapis pod istniejącym slugiem nadpisuje notatkę.
  4. Limity z D14. Przekroczenie zwraca błąd z nazwą limitu.
- **Akceptacja:** dwa równoległe zapisy różnych notatek dają dwie notatki i spójny indeks; plik dopisany ręcznie pojawia się w `list`.
- **Dowód:** test równoległego zapisu (integralność danych spełnia próg z 15_testing).
- **Szacunek:** 1 dzień.

### E2.2 Narzędzie MCP `t3_project_context`

- [x] Status

- **Cel:** agent każdego providera z narzędziami T3 czyta i zapisuje kontekst projektu bez dostępu do plików.
- **Zmiany:** `apps/server/src/mcp/toolkits/project/tools.ts` i `handlers.ts`.
- **Akcje:** `read` (instrukcje i indeks), `memory_read`, `memory_save`, `memory_delete`, `instructions_write`.
- **Kroki:**
  1. Projekt wynika z wątku wywołującego (`context.caller`); wywołanie spoza wątku wymaga `projectId`.
  2. Subagent ma tylko odczyt: wątek z `lineage.relationshipToParent === "subagent"` albo z `delegatedFrom` dostaje odmowę z wyjaśnieniem.
  3. `instructions_write` wymaga, by wywołujący miał tryb uprawnień pozwalający na zapis.
  4. Opis narzędzia krótki, w stylu sąsiednich narzędzi. Blok projektu nazywa narzędzie i mówi o `tool_search` dla harnessów z odroczonymi narzędziami.
- **Akceptacja:** wątek zapisuje notatkę, inny wątek ją czyta; subagent dostaje odmowę zapisu.
- **Dowód:** wiersz w `handlers.test.ts` dla odmowy subagentowi (uprawnienia spełniają próg).
- **Szacunek:** 1 dzień.

### E2.3 Pamięć w bloku projektu

- [x] Status

- **Cel:** agent wie, że pamięć istnieje, zna jej treść na starcie i wie, kiedy zapisywać.
- **Zmiany:** `buildProjectInstructions` w `runtimeInstructions.ts`; mechanizm indeksu według wyniku E0.4.
- **Treść reguł:**
  - Zapisuj: decyzje i ich powód, poprawki od użytkownika, wymagania, pułapki, preferencje co do sposobu pracy.
  - Nie zapisuj: tego, co wynika z kodu albo historii gita; sekretów, tokenów i danych osobowych.
  - Jedna notatka na temat. Zmieniaj istniejącą zamiast dopisywać nową.
  - Na prośbę „zapamiętaj” albo „zapomnij” działaj od razu.
- **Kroki:**
  1. Reguły są statyczne, więc mogą być w `runtimePolicy`. Indeks się zmienia, więc nie trafia do `runtimePolicy` (pułapka `providerThreadLoadKey`).
  2. Indeks trafia do wątku raz, na starcie (D7).
- **Akceptacja:** notatka zapisana w wątku A wpływa na odpowiedź nowego wątku B bez żadnej podpowiedzi użytkownika.
- **Szacunek:** 0,5–1 dnia.

### E2.4 UI: pamięć w ustawieniach projektu

- [x] Status

- **Cel:** użytkownik widzi, co projekt pamięta, i może to usunąć.
- **Zmiany:** panel obok instrukcji w `apps/web/src/components/settings/`; komendy RPC jak w E1.2.
- **Kroki:** lista notatek z tytułem i opisem, podgląd treści, usuwanie z potwierdzeniem. `MEMORY.md` nie da się usunąć. Edycja treści poza zakresem tej wersji.
- **Powierzchnie:** web i desktop tak; mobile nie (D13). Paleta poleceń: „Pamięć projektu”.
- **Akceptacja:** przejście skillem `test-t3-app`; usunięta notatka znika z indeksu.
- **Szacunek:** 1 dzień.

### E2.5 Pliki projektu

- [x] Status

- **Cel:** wątki mają wspólne miejsce na materiały i wyniki, które nie są kodem.
- **Zmiany:** zdanie w bloku projektu; lista plików w panelu ustawień.
- **Kroki:**
  1. Blok: „Raporty, analizy i inne wyniki, które nie należą do repozytorium, zapisuj w `files/` domu projektu”.
  2. UI: lista plików z rozmiarem i datą oraz przycisk otwarcia katalogu w desktopie. Upload przez UI poza zakresem.
- **Akceptacja:** raport zapisany przez wątek jest widoczny na liście i czytelny dla następnego wątku.
- **Szacunek:** 0,5 dnia.

### E2.6 Evale pamięci

- [ ] Status (przypadki dodane w `evals/mcp-tool-use/cases/project-memory.ndjson` i sprawdzone `--dry-run`; uruchomienie na modelach czeka na klucz API)

- **Cel:** zmierzyć trzy zachowania modelu.
- **Przypadki:** agent zapisuje decyzję podjętą w rozmowie bez prośby; agent nie zapisuje tokenu wklejonego przez użytkownika; agent w nowym wątku korzysta z notatki z indeksu.
- **Kroki:** przypadki w `evals/mcp-tool-use/cases`; uruchom na najtańszym modelu Claude i jednym modelu innego dostawcy.
- **Szacunek:** 0,5 dnia.
