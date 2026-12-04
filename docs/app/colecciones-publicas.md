# Colecciones públicas

Cada persona puede mostrar su colección a cualquiera, sin cuenta, en modo de solo lectura (#370). La base está descrita en [Colecciones públicas](../../supabase/README.md#colecciones-públicas) (#371); aquí, lo que hace la app (#372 y #373). El índice de la documentación está en el [README](../../README.md#documentación).

## Activar y desactivar desde «Tu cuenta» (#372)

- `src/account/PublicCollectionPanel.tsx`, entre «Perfil» y «Datos y privacidad»: un interruptor (casilla con `role="switch"`), el nombre público y la dirección. Al encenderlo no se publica nada: se abre el formulario con lo que podrá ver cualquiera (fotos, notas, ubicación, origen y bitácora incluidas) y se publica con «Hacer pública mi colección». Con la colección pública, la dirección completa, «Ver mi colección pública», «Copiar enlace» y «Cambiar nombre o dirección». Apagarlo pide confirmación y explica que los enlaces dejan de funcionar; se conservan el nombre y la dirección.
- La dirección se sugiere a partir del nombre (`suggestSlug`: sin tildes, minúsculas, guiones, 30 caracteres como mucho) mientras no se escriba otra, y se comprueba al escribir con `check_collection_slug()` (libre, tuya, ocupada, reservada o que no vale). Lo que manda es la base al guardar: `23505` en `profiles_public_slug_key` y `23514` en cada restricción se dicen en el campo que toca, sin perder lo escrito (`src/account/public-collection.ts`).
- Se guarda con un `update` del perfil propio (`public_since` con cualquier valor no nulo para activar, `null` para desactivar). Antes se asegura el perfil (`ensureProfile`).
- Sin conexión o con la sesión sin confirmar, el bloque lo dice y no lee ni cambia nada.
- Eliminar la cuenta tiene un paso nuevo, el primero: «Retirar tu colección pública» (`unpublishCollection` en `src/account/supabase-effects.ts`), para que nada quede a la vista si la eliminación se queda a medias.
- La página de privacidad dice que la colección es privada salvo que la hagas pública, qué se muestra, qué no y cómo se retira.

## Páginas públicas (#373)

- Rutas, con o sin sesión: `/coleccionistas` (listado, de 24 en 24, `?pagina=`), `/coleccionistas/<dirección>` (la colección, de 48 en 48) y `/coleccionistas/<dirección>/<planta>` (la ficha). Se construyen con `src/collectors/paths.ts`.
- Todo va en su propio chunk (`CollectorsRoutes`, cargado de forma diferida desde `App.tsx`): no añade JavaScript a la carga inicial.
- Reutilizan las piezas de «Mi colección»: `PlantCard` con `publicPath` (sin menú de acciones, enlaza a la ficha pública), `PlantDetailView` con `canEdit={false}`, `PlantGallery` con `viewOnly` (todas las fotos y el visor, sin «Añadir o quitar fotos», «Editar fecha y nota» ni «Ordenar») y `LogEntryItem` sin `onDelete`. No hay ningún control de edición, tampoco para el dueño: si con su sesión tiene en su colección alguna de las plantas que se ven, la página le ofrece solo el enlace a «Mi colección» (o a la planta en ella).
- Los datos llegan con el cliente público (`getPublicSupabase`, sin token) desde `src/collectors/data.ts`. Los campos que los tipos generados dan por no nulos pero pueden llegar `null` se tratan como opcionales. Una dirección o una planta que no existe y una de una colección privada dan lo mismo: «Colección no encontrada» o «Planta no encontrada».
- Sin memoria entre pantallas (`usePublicRead`, a diferencia del catálogo): una colección puede dejar de ser pública en cualquier momento y no debe seguir viéndose lo leído antes.
- Fotos: se descargan como las de «Mi colección» (Blob y URL de objeto, `src/photos/read.ts`), pero con el cliente público y sin guardarlas en el dispositivo (`src/collectors/images.ts`): la política `plant_photos_select_public` deja leerlas a `anon`. No hacen falta URL firmadas.
- Navegación: «Coleccionistas» junto a «Catálogo» en la barra pública y en la de la app, desde 900 px de ancho (`src/components/useWideBar.ts`): por debajo, en la barra de la app las pestañas se montaban sobre el logotipo y la cuenta, y en la pública los botones de acceso se partían en varias líneas. Se decide con `matchMedia` y no con una variante de Tailwind para no añadir CSS a la hoja inicial, que está al 99,8 % de su presupuesto. Por eso en jsdom (sin `matchMedia`) no aparece, y lo prueban las e2e.

## Service worker, CSP y prerenderizado

- **Service worker:** no cambia. Responde cualquier navegación con `index.html` (`navigateFallback`) y precachea el chunk nuevo como los demás; los datos y las fotos no se guardan.
- **CSP (`apps/web/vercel.json` y `apps/web/seguridad/politica.ts`):** no cambia. Las peticiones van al mismo origen de Supabase que el resto (`connect-src`) y las fotos se pintan con URL `blob:`, que `img-src` ya admite.
- **Prerenderizado:** solo se prerenderiza la portada (`/`); estas páginas, como el catálogo, se pintan en el navegador. Posicionarlas en buscadores queda fuera del #370. La cabecera de la portada prerrenderada lleva «Coleccionistas» como en escritorio (`useWideBar` da `true` al prerrenderar), para que al sustituirla por la de la app no se mueva nada (lo comprueba `e2e/portada.spec.ts` a 1536 px).

## Pruebas

- Unitarias: `src/account/public-collection.test.ts`, `src/account/PublicCollectionPanel.test.tsx` (con `public-collection-memory.ts`), `src/collectors/CollectorsRoutes.test.tsx` (con un `fetch` simulado que comprueba que nada lleva el token) y las de la eliminación de la cuenta y la privacidad.
- De extremo a extremo: `e2e/coleccion-publica-cuenta.spec.ts` (activar, dirección ocupada, cambiar el nombre, desactivar y recargar) y `e2e/coleccionistas.spec.ts` (un visitante sin sesión recorre listado, colección y ficha; una colección privada o desactivada responde «no encontrada»; el dueño solo tiene el enlace a «Mi colección»). El Supabase simulado responde las funciones y las fotos públicas (ver [Pruebas](../pruebas.md#qué-se-prueba-y-qué-se-simula)).
