import { Link } from 'react-router'
import type { CollectionPlant } from '../collection/model.ts'
import { useCollection } from '../collection/useCollection.ts'
import { Button } from '../components/ui/Button.tsx'
import { Modal } from '../components/ui/Modal.tsx'
import { FROM_INVENTORY } from '../detail/navigation.ts'
import { PlantData, PlantMeta, PlantName } from '../detail/PlantDetailView.tsx'
import { PlantGallery } from '../detail/PlantGallery.tsx'
import { usePlantGallery } from '../detail/usePlantGallery.ts'
import { plantDetailPath } from '../routes/paths.ts'

function BloomPhotos({ plant }: { plant: CollectionPlant }) {
  const { userId } = useCollection()
  const gallery = usePlantGallery(plant, userId)

  return (
    <PlantGallery plant={plant} gallery={gallery} bloomOnly readOnly={null} />
  )
}

export default function PlantPreviewModal({
  plant,
  view,
  onClose,
}: {
  plant: CollectionPlant
  view: 'detail' | 'bloom'
  onClose: () => void
}) {
  return (
    <Modal
      title={view === 'detail' ? 'Detalle de especie' : 'Floración de especie'}
      onCancel={onClose}
      panelClassName={`flex max-h-full w-full flex-col gap-space-4 overflow-y-auto overscroll-contain rounded-lg bg-neutral-0 p-space-4 sm:p-space-5 shadow-card ${view === 'bloom' ? 'max-w-3xl' : 'max-w-xl'}`}
    >
      <p className="text-lg text-secondary-strong">
        <PlantName plant={plant} />
      </p>
      {view === 'detail' ? (
        <>
          <PlantMeta plant={plant} />
          <PlantData plant={plant} canEdit={false} withGenusDetails={false} />
          {plant.notes && (
            <section>
              <h3 className="font-semibold">Notas</h3>
              <p className="whitespace-pre-wrap wrap-anywhere">{plant.notes}</p>
            </section>
          )}
        </>
      ) : (
        <BloomPhotos plant={plant} />
      )}
      <div className="flex flex-wrap justify-end gap-space-2">
        {view === 'detail' && (
          <Link
            to={plantDetailPath(plant.id)}
            state={FROM_INVENTORY}
            className="orki-btn orki-btn--secondary"
            onClick={onClose}
          >
            Abrir ficha completa
          </Link>
        )}
        <Button onClick={onClose}>Cerrar</Button>
      </div>
    </Modal>
  )
}
