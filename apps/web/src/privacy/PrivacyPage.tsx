import { Link, useLocation } from 'react-router'
import { TextPage, type TextPageSection } from '../components/TextPage.tsx'
import { PATHS } from '../routes/paths.ts'
import {
  isPrivacyContactPending,
  PRIVACY_CONTACT,
  privacyContactHref,
} from './contact.ts'

// Página pública de privacidad (/privacidad, #111, parte de #26), con el
// diseño de página de texto del design system (#202, #194): índice «En esta
// página» con cuatro secciones («Qué datos guardamos», «Quién puede verlos»,
// «Qué se guarda en tu dispositivo» y «Cómo eliminar tu cuenta»), cada una
// con una frase de resumen; las secciones anteriores del texto aprobado van
// dentro, íntegras, como subsecciones (h3). El contacto cierra la página,
// fuera del índice.
//
// Texto revisado y aprobado por el responsable del proyecto el 22 de
// noviembre de 2026. Lo redactó un agente a partir del código (modo sin
// conexión, eventos de uso, Sentry, cola de propuestas y exportación a CSV).
// No es asesoría legal y no lo ha revisado nadie con criterio legal (ley
// peruana de protección de datos personales, #26); sigue siendo conveniente.
// Al cambiar lo que guarda o envía la app (eventos, Sentry,
// lo que se guarda en el dispositivo...), este texto cambia con ella.
//
// Con el #202 el texto aprobado se conserva entero salvo la atribución del
// catálogo, que pasó a «Créditos y fuentes» (con un enlace desde aquí); se
// reagrupó en cuatro secciones y se añadieron las frases de resumen: de ahí
// la fecha nueva.
// Con el #184 (varias fotos por planta) cambió lo que ve el equipo del
// catálogo de las plantas por validar: hasta seis fotos y todas las de esas
// plantas, no solo la principal.
// Con el #267 (aprobado por el responsable el 23 de noviembre de 2026) se
// añadieron las notas de cada planta (#265) y la bitácora: qué se guarda,
// dónde, que solo las ve su dueño (tampoco el equipo del catálogo), que la
// bitácora no se guarda en el dispositivo, que no va en el CSV y cómo se
// borran (el registro, la planta o la cuenta).
// Con el #284 se añadieron las fotos de una planta ya registrada que no
// llegaron a subirse (qué, para qué, cuándo se borran y que caducan a los
// siete días). Publicado al fusionar el #309, el 24 de noviembre de 2026.
// Con el #291 se añadieron el identificador de cada planta (CAT-012) y lo que
// se guarda de cada foto (orden, fecha, nota y floración), y el diálogo de
// eliminar la cuenta pasó a enumerar lo mismo, bitácora incluida.
// Con el #293 se añadió el plazo de los eventos de uso (13 meses), que cumple
// cada día el workflow «Retención de eventos» con
// public.purge_expired_product_events(); pendiente de aprobar por el
// responsable.
// Con el #372 (colecciones públicas, #370) la colección deja de ser siempre
// privada: es privada salvo que su dueño la haga pública desde «Tu cuenta».
// Se reescribieron «Quién puede verlos» (con la subsección «Si haces pública
// tu colección»: qué se muestra, qué no y cómo se retira), lo que guarda el
// perfil, la frase de las fotos sin dirección pública y el primer paso de la
// eliminación de la cuenta. Redactado por un agente a partir de las
// decisiones del responsable del 3 de diciembre de 2026; pendiente de aprobar
// por el responsable.
// Con el #379 (moderación de las colecciones públicas, #376) se añadieron que
// el equipo puede retirar una colección u ocultar una planta de lo público,
// o pedir que cambie el nombre o la dirección, siempre con un motivo que ve
// el dueño; la lista de palabras no permitidas; lo que guarda el perfil y la
// planta en ese caso; que el equipo ve las fotos de lo retirado para
// revisarlo, y que el registro de esas acciones se conserva aunque se
// elimine la cuenta. Redactado por un agente a partir de las decisiones del
// responsable del 4 de diciembre de 2026; pendiente de aprobar por el
// responsable.
// PrivacyPage.test.tsx comprueba que no falta ninguna frase del texto
// aprobado, y user-data-columns.test.tsx, que este texto y el diálogo citan
// cada columna que rellena el usuario en plants, plant_photos y
// plant_log_entries.
//
// Va en su propio chunk (carga diferida desde App.tsx), sin importar Clerk.
// El enlace de volver lo pone TextPage según de dónde se vino.

/** Fecha de la última actualización del texto, en el formato que se muestra. */
const PRIVACY_LAST_UPDATED = '4 de diciembre de 2026'
const PRIVACY_LAST_UPDATED_ISO = '2026-12-04'

function sections(state: unknown): TextPageSection[] {
  return [
    {
      id: 'privacidad-datos',
      title: 'Qué datos guardamos',
      summary:
        'Los datos de tu cuenta, las plantas que registras con sus notas y su bitácora, y las fotos que decides añadir, además de algunas mediciones de uso y errores.',
      children: (
        <>
          <ul>
            <li>
              <strong>Tu cuenta:</strong> tu correo y, si entras con Google, los
              datos de tu perfil de Google que recibe el servicio de acceso
              (como tu nombre y tu foto). Además, orqui.app guarda un perfil con
              tu identificador de usuario y el idioma de la app. Si haces
              pública tu colección, el perfil guarda también el nombre público y
              la dirección que elijas y desde cuándo es pública. Si el equipo de
              orqui.app la retira o te pide cambiar el nombre o la dirección,
              guarda también el motivo y la fecha; y si oculta una planta de lo
              público, la planta guarda el motivo y la fecha.
            </li>
            <li>
              <strong>Tus plantas:</strong> lo que registras de cada una: el
              nombre, el género, el tipo, la fecha de adquisición, el origen y,
              si los añades, la ubicación, el apodo, el color de la flor y su
              estado (activa, perdida o regalada). También las notas que
              escribas sobre ella y su identificador (como CAT-012), que
              orqui.app le asigna al registrarla y no cambia.
            </li>
            <li>
              <strong>La bitácora de tus plantas:</strong> los registros que
              añades a cada una: el tipo de actividad (riego, nutrición,
              mantenimiento preventivo o sanidad preventiva), el título, la
              fecha y la hora en que lo guardaste y, si los añades, una
              descripción, una foto y si observaste floración.
            </li>
            <li>
              <strong>Las fotos de tus plantas:</strong> antes de subirlas, la
              app las reduce en tu dispositivo y les quita los metadatos que
              guarda la cámara, incluida la ubicación. Se guardan la foto y una
              miniatura, el orden en que las colocas y, si los añades, la fecha
              de la foto, una nota sobre ella y si la planta estaba en
              floración. Las fotos de la bitácora se preparan igual.
            </li>
            <li>
              <strong>Mediciones de uso y errores:</strong> lo explicamos en la
              sección siguiente.
            </li>
          </ul>
          <p>
            Los usamos para que la app funcione: que entres en tu cuenta y veas
            y gestiones tu colección. Las mediciones y los errores, además, para
            mejorarla.
          </p>
          <h3 className="orki-textpage__subheading">
            Mediciones de uso y errores
          </h3>
          <p>La app registra dos tipos de evento de uso:</p>
          <ul>
            <li>
              <strong>Cuando registras una planta:</strong> cuánto tardaste, si
              llevaba foto y si el nombre quedó «por validar».
            </li>
            <li>
              <strong>Cuando buscas si ya tienes una planta</strong> («¿Ya la
              tengo?»): cuánto tardó la respuesta y cuál fue (la tienes, no la
              tienes o tienes parecidas).
            </li>
          </ul>
          <p>
            Cada evento lleva también tu identificador de usuario, la hora y si
            se generó sin conexión. No lleva el texto que buscaste, los nombres
            de tus plantas, tu correo ni tu nombre.
          </p>
          <p>
            Los usamos para saber si la app cumple su objetivo: que registrar
            una orquídea tome menos de un minuto y que saber si ya la tienes
            tome menos de cinco segundos.
          </p>
          <p>Los eventos de uso se borran a los 13 meses.</p>
          <p>
            Si la app falla, envía el error a Sentry para que podamos
            corregirlo. El informe lleva el mensaje del error, en qué parte del
            código ocurrió, la dirección de la pantalla, tu navegador y tu
            sistema, la versión de la app, tu identificador de usuario y los
            últimos pasos que hiciste en la app (pantallas abiertas, botones
            pulsados y peticiones al servidor). Antes de enviarlo, la app quita
            tu correo, tu nombre, tu dirección IP, las cookies, el contenido de
            las peticiones, lo que escribiste en la búsqueda y en otros
            parámetros de las direcciones, tu zona horaria y tu idioma, los
            mensajes de la consola y los textos de los botones pulsados. No
            graba la pantalla ni mide el rendimiento.
          </p>
          <p>
            Sentry también recibe un aviso cada vez que abres la app, con la
            versión, tu navegador y tu identificador de usuario, para saber
            cuántas veces termina con un fallo.
          </p>
          <p>
            En orqui.app no hay publicidad ni otros servicios de analítica o de
            publicidad.
          </p>
          <h3 className="orki-textpage__subheading">
            Dónde se guardan y quién los procesa
          </h3>
          <ul>
            <li>
              <strong>Clerk</strong> gestiona el acceso: tu cuenta, tu correo,
              el acceso con Google y tu sesión.
            </li>
            <li>
              <strong>Supabase</strong> guarda tu perfil, tus plantas con sus
              notas y su bitácora, sus fotos y tus eventos de uso. Las fotos
              están en un almacenamiento privado: no tienen una dirección
              pública. Solo las puedes ver tú, salvo que hagas pública tu
              colección: entonces cualquiera puede verlas desde ella, mientras
              siga siendo pública.
            </li>
            <li>
              <strong>Sentry</strong> recibe los informes de errores de la app.
            </li>
            <li>
              <strong>Vercel</strong> aloja la app y la entrega a tu navegador.
            </li>
          </ul>
          <p>
            El catálogo de especies que usa el buscador es común para todos y no
            contiene datos de quienes usan orqui.app. Las fotos de referencia de
            las especies muestran el nombre de su autor, como exige su licencia.
            La fuente del catálogo y las licencias están en{' '}
            <Link to={PATHS.credits} state={state}>
              Créditos y fuentes
            </Link>
            .
          </p>
        </>
      ),
    },
    {
      id: 'privacidad-acceso',
      title: 'Quién puede verlos',
      summary:
        'Tu colección es privada salvo que la hagas pública. Si el nombre de una planta queda por validar, el equipo del catálogo puede revisar el nombre y las fotos asociadas.',
      children: (
        <>
          <p>
            Tus plantas, sus notas, su bitácora y sus fotos solo las ves tú,
            salvo que hagas pública tu colección. La base de datos solo entrega
            a cada cuenta sus propias plantas.
          </p>
          <p>
            Las personas que administran el catálogo de especies tienen dos
            excepciones:
          </p>
          <ul>
            <li>
              Pueden ver cuántas plantas de todos los usuarios están enlazadas a
              cada especie: solo el número, sin saber de quién son.
            </li>
            <li>
              Ven las plantas cuyo nombre está «por validar», para confirmar a
              qué especie corresponden. Las ven agrupadas con las de otros
              usuarios que escribieron el mismo nombre con el mismo género. De
              cada grupo ven el nombre tal como lo escribió la mayoría, el
              género, el tipo más frecuente, cuántas plantas hay y hasta seis
              fotos. Pueden abrir todas las fotos de esas plantas mientras el
              nombre está «por validar», no las de las demás. No reciben el
              origen, la ubicación, el apodo, las fechas, las notas de la planta
              ni las de las fotos, y la pantalla no les muestra de quién son.
              Tampoco ven la bitácora de esas plantas, ni sus registros ni sus
              fotos.
            </li>
          </ul>
          <p>
            Los cambios que hacen en el catálogo quedan registrados. Cuando
            resuelven un nombre «por validar», el registro guarda ese nombre, el
            género y cuántas plantas había, pero no de quién eran ni sus fotos.
          </p>
          <p>
            Ninguna cuenta de la app puede leer los eventos de uso, tampoco los
            tuyos: solo se consultan en la base de datos para calcular las
            mediciones.
          </p>
          <h3 className="orki-textpage__subheading">
            Si haces pública tu colección
          </h3>
          <p>
            Desde <Link to={PATHS.account}>Tu cuenta</Link> puedes hacer pública
            tu colección, con un nombre público y una dirección que eliges (como
            orqui.app/coleccionistas/tu-nombre). Hasta que lo hagas, nadie más
            la ve. Mientras sea pública, cualquiera, sin cuenta, puede ver en
            esa dirección y en el listado de coleccionistas:
          </p>
          <ul>
            <li>Tu nombre público, tu dirección y cuántas plantas tienes.</li>
            <li>
              De cada planta activa, todo lo que registraste: el identificador,
              el nombre, la especie, el género, el tipo, el color de la flor, el
              apodo, la fecha de adquisición, el origen, la ubicación y las
              notas.
            </li>
            <li>
              Todas sus fotos, con su fecha, su nota y si la planta estaba en
              floración.
            </li>
            <li>Su bitácora: todos sus registros, con sus fotos.</li>
          </ul>
          <p>
            No se muestran tu correo, el nombre y la foto de tu cuenta de acceso
            ni las plantas perdidas o regaladas. Nadie puede cambiar nada desde
            ahí, tampoco tú: se edita desde Mi colección.
          </p>
          <p>
            La dirección interna de cada foto incluye tu identificador de
            usuario: un código que no contiene tu nombre ni tu correo y que no
            da acceso a tu cuenta.
          </p>
          <p>
            Puedes dejar de mostrarla cuando quieras, desde Tu cuenta: vuelve a
            ser privada, las direcciones de tu colección y de sus plantas dejan
            de funcionar y sus fotos ya no se pueden ver. Se guardan tu nombre
            público y tu dirección para cuando quieras volver a mostrarla. Lo
            que alguien ya vio o guardó mientras era pública (por ejemplo, una
            captura de pantalla) no se puede retirar.
          </p>
          <p>
            El equipo de orqui.app puede retirar de lo público tu colección
            entera o una planta concreta, por ejemplo si el nombre, la
            dirección, las fotos o las notas son ofensivos o suplantan a
            alguien, y pedirte que cambies el nombre público o la dirección.
            Siempre lo hace con un motivo, que ves en Tu cuenta o en la planta,
            sin correo. Mientras siga retirada, no puedes volver a mostrar la
            colección ni la planta. Para revisarlas, el equipo puede ver sus
            fotos mientras estén retiradas. El nombre público y la dirección
            tampoco pueden llevar palabras de una lista de insultos y términos
            inapropiados.
          </p>
        </>
      ),
    },
    {
      id: 'privacidad-dispositivo',
      title: 'Qué se guarda en tu dispositivo',
      summary:
        'Una copia de tu inventario y lo que la app necesita para funcionar sin conexión; casi todo se borra al cerrar sesión.',
      children: (
        <>
          <ul>
            <li>
              Una copia de tu inventario, para que puedas verlo y buscar en él
              sin conexión. Se borra al cerrar sesión.
            </li>
            <li>
              Las miniaturas de tus fotos, para que la colección cargue rápido y
              se vea sin conexión. Se borran al cerrar sesión.
            </li>
            <li>
              Los eventos de uso que aún no se enviaron, por ejemplo porque no
              había conexión. Se borran al enviarse, a los 29 días o al cerrar
              sesión.
            </li>
            <li>
              Tu identificador de usuario (no tu correo ni tu nombre), para
              mostrarte tu copia sin conexión. Se borra al cerrar sesión. Si
              cierras sesión sin conexión, se guarda hasta que la app pueda
              avisar al servicio de acceso.
            </li>
            <li>
              Los borradores de las plantas que estás registrando (hasta dos),
              con sus fotos si las elegiste, para no perderlos si se recarga la
              página o te quedas sin conexión. Cada uno se borra al registrarla
              o al descartarlo, y caduca a las 24 horas de su último cambio.
            </li>
            <li>
              Las fotos de una planta ya registrada que no llegaron a subirse
              (por ejemplo, si saliste de la pantalla, recargaste la página o te
              quedaste sin conexión mientras subían), para que puedas subirlas
              desde su ficha. Se borran al subirlas o al descartarlas, si se
              entra con otra cuenta en este dispositivo y al eliminar tu cuenta,
              y caducan a los siete días.
            </li>
            <li>Cómo prefieres ver el inventario (lista o cuadrícula).</li>
            <li>
              La bitácora no se guarda en tu dispositivo: para verla, añadir o
              eliminar registros hace falta conexión. Mientras la ves, sus fotos
              solo están en la memoria de la pestaña abierta.
            </li>
            <li>
              Los archivos de la propia app, para que abra sin conexión, y lo
              que el servicio de acceso necesita para mantener tu sesión.
            </li>
          </ul>
          <p>
            Cerrar sesión borra la copia, las miniaturas, los eventos pendientes
            y tu identificador, también sin conexión. Mientras no la cierres,
            quien tenga tu dispositivo desbloqueado puede ver la copia de tu
            inventario.
          </p>
        </>
      ),
    },
    {
      id: 'privacidad-eliminar',
      title: 'Cómo eliminar tu cuenta',
      summary: (
        <>
          Desde <Link to={PATHS.account}>Tu cuenta</Link>, con conexión. No se
          puede deshacer; antes puedes descargar tu inventario.
        </>
      ),
      children: (
        <>
          <p>
            Desde la app, con la sesión iniciada:{' '}
            <Link to={PATHS.account}>Tu cuenta, Eliminar mi cuenta</Link>.
            Necesitas conexión. Lo primero que se hace es retirar tu colección
            pública, si la tienes, para que nada quede a la vista aunque la
            eliminación se quede a medias. Se borran tus plantas con sus notas y
            su bitácora, sus fotos (también las de la bitácora), tu perfil, tus
            eventos de uso y tu cuenta de acceso. También lo que orqui.app
            guarda en ese dispositivo: la copia de tu inventario, las
            miniaturas, los eventos pendientes de enviar, tu identificador, los
            borradores y tus preferencias. No se puede deshacer.
          </p>
          <p>
            No se borran los informes de errores que ya se enviaron a Sentry
            (llevan tu identificador, no tu correo). Tampoco el registro de
            cambios del catálogo: si ya se resolvió un nombre que escribiste,
            ese nombre sigue ahí, sin decir de quién era.
          </p>
          <p>
            Tampoco se borra el registro de lo que el equipo hizo con tu
            colección pública (retirarla, ocultar una planta o pedirte un
            cambio): guarda quién lo hizo, cuándo, el motivo, tu identificador y
            el nombre público, la dirección y el identificador de la planta que
            había en ese momento.
          </p>
          <h3 className="orki-textpage__subheading">
            Borrar un registro o una planta
          </h3>
          <p>
            Puedes eliminar un registro de la bitácora desde la ficha de su
            planta: se borra con su foto. Al eliminar una planta se borran
            también sus notas, toda su bitácora y todas sus fotos. Las dos cosas
            necesitan conexión y no se pueden deshacer.
          </p>
          <h3 className="orki-textpage__subheading">Descargar tu inventario</h3>
          <p>
            Antes, o cuando quieras, puedes descargar tu inventario en un
            archivo CSV con «Exportar a CSV», al final de{' '}
            <Link to={PATHS.collection}>Mi colección</Link>. Incluye todas tus
            plantas, también las perdidas y regaladas, con todos sus datos, sus
            notas y la fecha en que las registraste. No incluye las fotos ni la
            bitácora.
          </p>
        </>
      ),
    },
  ]
}

function Contact() {
  const contactPending = isPrivacyContactPending()
  return (
    <section
      aria-labelledby="privacidad-contacto"
      className="orki-textpage__section"
    >
      <h2 id="privacidad-contacto" className="orki-textpage__heading">
        Contacto
      </h2>
      {contactPending ? (
        <p>
          Todavía no hay un medio de contacto publicado para consultas de
          privacidad.
        </p>
      ) : (
        <p>
          Para cualquier consulta sobre tus datos, escribe a{' '}
          <a href={privacyContactHref()}>{PRIVACY_CONTACT}</a>.
        </p>
      )}
    </section>
  )
}

export default function PrivacyPage() {
  const state: unknown = useLocation().state
  return (
    <TextPage
      title="Privacidad"
      lead="Qué datos guarda orqui.app, dónde, quién puede verlos y cómo borrarlos."
      updated={{ label: PRIVACY_LAST_UPDATED, iso: PRIVACY_LAST_UPDATED_ISO }}
      sections={sections(state)}
    >
      <Contact />
    </TextPage>
  )
}
