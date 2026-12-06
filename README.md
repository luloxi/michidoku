# Michidoku

Un gato por fila, por columna y por zona, y ninguno toca a otro (ni en diagonal). Sin anuncios, sin cuentas, sin rastreo.

- Pistas, deshacer, rehacer y Xs automáticas: siempre gratis e ilimitadas.
- Un gato mal puesto se marca en rojo y bloquea el tablero hasta retirarlo. Los errores solo se cuentan en las estadísticas.
- Puzzle diario (7×7) igual para todos según la fecha, y tamaños de 5×5 a 9×9.
- Todo se guarda en el navegador (`localStorage`).

Sitio: https://michidoku.lulox.com.ar

## Desarrollo

```
npm test        # generador, solver (unicidad), pistas, estado y estadísticas
npx wrangler dev
npm run deploy  # Cloudflare Workers (assets estáticos en public/)
```

`public/core.js` genera y resuelve (cada puzzle tiene una única solución, verificada en los tests). `public/state.js` es el juego sin DOM. La carpeta `public/` también se copia a [Genki](https://genki.lulox.com.ar) como app de Juegos (`node scripts/export-genki.mjs /ruta/a/genki`). Un push a `main` corre `npm test` y despliega solo en Cloudflare.
