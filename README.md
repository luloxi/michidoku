# Michidoku

Un gato por fila, por columna y por zona, y ninguno toca a otro (ni en diagonal). Sin anuncios, sin cuentas, sin rastreo.

- Un toque marca o saca la X, un doble toque pone el gato, y un toque sobre un gato lo saca.
- Al poner un gato bien, se marcan solas las casillas que ya no pueden usarse (se puede apagar en Ajustes).
- Pistas, deshacer, rehacer y Xs automáticas: siempre gratis e ilimitadas.
- Un gato mal puesto se pone rojo. Se saca tocándolo. Los errores solo se cuentan en las estadísticas.
- Puzzle diario (7×7) igual para todos según la fecha. En Jugar el tamaño (de 5×5 a 12×12) sigue tu nivel: fácil, medio o difícil. El rango se elige en Ajustes.
- Todo se guarda en el navegador (`localStorage`).

Sitio: https://michidoku.lulox.com.ar

## Desarrollo

```
npm test        # generador, solver (unicidad), pistas, estado y estadísticas
npx wrangler dev
npm run deploy  # Cloudflare Workers (assets estáticos en public/)
```

`public/core.js` genera y resuelve (cada puzzle tiene una única solución, verificada en los tests). `public/state.js` es el juego sin DOM. La carpeta `public/` también se copia a [Genki](https://genki.lulox.com.ar) como app de Juegos (`node scripts/export-genki.mjs /ruta/a/genki`). Un push a `main` corre `npm test` y despliega solo en Cloudflare.
