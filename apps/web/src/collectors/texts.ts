// Textos de las colecciones públicas (#373).

const NUMBER = new Intl.NumberFormat('es')

/** «1 coleccionista», «24 coleccionistas». */
export function collectorsCountText(count: number): string {
  return count === 1
    ? '1 coleccionista'
    : `${NUMBER.format(count)} coleccionistas`
}

/** «1 ejemplar», «120 ejemplares». */
export function specimensText(count: number): string {
  return count === 1 ? '1 ejemplar' : `${NUMBER.format(count)} ejemplares`
}

export const COLLECTORS_TEXT = {
  title: 'Coleccionistas',
  lead: 'Colecciones que sus dueños decidieron mostrar. Puedes recorrerlas sin cuenta; desde aquí nadie puede cambiar nada.',
  listLabel: 'Coleccionistas con su colección pública',
  pagesLabel: 'Páginas de coleccionistas',
  loading: 'Cargando los coleccionistas…',
  emptyTitle: 'Todavía nadie muestra su colección.',
  emptyText:
    'Si tienes cuenta, puedes mostrar la tuya desde Tu cuenta, en «Colección pública».',
  emptyAction: 'Ir a Tu cuenta',
  back: 'Volver a coleccionistas',
  backToCollection: (name: string) => `Volver a la colección de ${name}`,
  backToAnyCollection: 'Volver a la colección',
  collectionLoading: 'Cargando la colección…',
  collectionLabel: (name: string) => `Plantas de ${name}`,
  collectionPagesLabel: (name: string) => `Páginas de la colección de ${name}`,
  collectionEmpty: 'Esta colección todavía no tiene plantas a la vista.',
  collectionNotFoundTitle: 'Colección no encontrada',
  collectionNotFound:
    'Esta colección no existe o ya no es pública: su dueño puede haber dejado de mostrarla o cambiado su dirección.',
  plantLoading: 'Cargando la planta…',
  plantNotFoundTitle: 'Planta no encontrada',
  plantNotFound:
    'Esta planta no existe o ya no se puede ver: puede que su colección haya dejado de ser pública o que la planta ya no esté en ella.',
  page: (page: number, pageCount: number) => `Página ${page} de ${pageCount}`,
  owner:
    'Es tu colección. Aquí se ve como la ve cualquiera; para cambiar algo,',
  ownerLink: 've a Mi colección',
  ownerPlantLink: 'abre la planta en Mi colección',
  notes: 'Notas',
  log: 'Bitácora',
  logLabel: 'Registros de la bitácora',
  logEmpty: 'Sin registros en la bitácora.',
  logPartial: (shown: number, total: number) =>
    `Se muestran los ${NUMBER.format(shown)} registros más recientes de ${NUMBER.format(total)}.`,
  photoAlt: (name: string) => `Foto de una planta de ${name}`,
  offlineTitle: 'Sin conexión',
  offlineText:
    'Las colecciones públicas no se guardan en el dispositivo: vuelve a intentarlo cuando tengas conexión.',
  failedTitle: 'No se pudo cargar',
  failedText: 'Hubo un fallo al comunicarse con el servidor.',
  retry: 'Reintentar',
} as const
