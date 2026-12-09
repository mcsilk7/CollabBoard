# CollabBoard

Samodzielnie hostowana, polskojęzyczna aplikacja wspólnej tablicy dla sieci domowej i małych zespołów.

## MVP 1.0

- ekran główny i tworzenie tablic
- nieskończona powierzchnia robocza
- przesuwanie widoku i zoom
- zaznaczanie i usuwanie obiektów
- ołówek i gumka
- tekst
- linia i strzałka
- prostokąt, koło i romb
- automatyczny zapis stanu w przeglądarce
- responsywny tryb podglądu na telefonach
- szkielet API i WebSocket gotowy pod synchronizację
- PostgreSQL i Caddy w Docker Compose

## Uruchomienie lokalne

Wymagania: Node.js 20+ i Docker z Docker Compose.

```bash
cp .env.example .env
npm install --prefix frontend
npm install --prefix backend
npm run dev --prefix frontend
```

Backend uruchomisz osobno:

```bash
npm run dev --prefix backend
```

## Uruchomienie w Dockerze

```bash
docker compose up --build -d
docker compose ps
```

Domyślnie aplikacja działa pod `http://localhost`. PostgreSQL i storage nie są wystawiane bezpośrednio do Internetu.

## Kolejne etapy

1. Uwierzytelnianie i role tablic
2. Yjs + trwała historia dokumentów
3. Wspólne kursory i obecność
4. Wgrywanie zdjęć i PDF
5. Kopie zapasowe i przywracanie
6. PWA dla telefonów

## Uwaga

Aktualny MVP zapisuje dokumenty w `localStorage` przeglądarki. Backend zawiera szkielet REST i WebSocket, a pełną trwałość w PostgreSQL należy podłączyć przed wdrożeniem współdzielonym.
