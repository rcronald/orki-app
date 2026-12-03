/**
 * Opción de un grupo de opción única con aspecto de tarjeta: una `label` con
 * un radio nativo oculto (`sr-only`) dentro. Borde de 1,5 px
 * color-neutral-200 y radius-md; la elegida, con borde
 * color-secondary-strong (cada grupo añade su fondo); el anillo de foco, por
 * `has-[:focus-visible]`. La usan los grupos del diálogo de la bitácora
 * (#267) y el color de la flor del registro y la edición (#363).
 */
export const CHOICE_CARD_CLASSES =
  'group flex cursor-pointer items-center rounded-md border-[1.5px] border-neutral-200 bg-neutral-0 text-md text-neutral-900 has-[:checked]:border-secondary-strong has-[:focus-visible]:outline-[2px] has-[:focus-visible]:outline-offset-[2px] has-[:focus-visible]:outline-secondary has-[:focus-visible]:outline-solid has-[:disabled]:cursor-not-allowed'
