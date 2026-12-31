# Corpus de grids/cofres

Aquí va el material para entrenar y validar la detección estructural de grids de cofres/inventario. Está separado del corpus de tooltips de genes (`training/verified`, `training/failed`).

## Dónde poner imágenes

- `unlabeled/`: pon aquí capturas nuevas sin clasificar.
- `verified/`: capturas correctas ya validadas.
- `failed/`: capturas malas, recortadas, borrosas, sin grid visible o imposibles de anotar.
- `annotations/`: un JSON por cada imagen verificada, con el mismo nombre base que la imagen pero extensión `.json`.

## Qué capturas interesan

Mejor pantalla completa o ventana completa del juego, no recortes manuales. Interesa variedad de:

- resolución: 1280x720, 1920x1080, 2560x1440, 3840x2160, etc.
- aspect ratio: 16:9, 16:10, ultrawide, ventana si aplica
- escala de UI de Rust
- tipo/tamaño de cofre: distintas filas y columnas
- skins/variaciones visuales de cajas si las hay
- slot seleccionado en distintas posiciones
- inventario parcialmente lleno/vacío

## Anotación

Para cada imagen verificada `verified/<nombre>.png` debe existir `annotations/<nombre>.json`.

Coordenadas en píxeles nativos de la captura. Rows/cols son 1-based. Si un dato no se sabe, se omite o se pone `null`.

Formato inicial:

```json
{
  "image": "Screenshot ejemplo.png",
  "capture": {
    "width": 1920,
    "height": 1080,
    "uiScale": 1.0,
    "window": "fullscreen",
    "notes": "opcional"
  },
  "grids": [
    {
      "role": "chest",
      "kind": "large wooden box",
      "x": 1148,
      "y": 154,
      "w": 558,
      "h": 744,
      "cols": 6,
      "rows": 8,
      "selectedCell": { "row": 1, "col": 1 }
    }
  ]
}
```

`bbox` (`x`, `y`, `w`, `h`) debe cubrir el área completa de celdas del grid, incluyendo sus bordes/separadores. Si aparece también el inventario del jugador y queremos anotarlo, se añade como otro grid con `role: "player"`.

## Reglas prácticas

- No renombres a mano salvo que haya colisiones; el JSON guarda los metadatos importantes.
- No uses recortes: la detección debe aprender a encontrar el grid dentro de la pantalla completa.
- Si no sabes la escala de UI exacta, deja `uiScale: null` y escribe una nota como `"uiScaleNote": "small/normal/large"`.
- Las imágenes malas van a `failed/`; no hace falta anotarlas.
