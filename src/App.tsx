import { FormEvent, useEffect, useMemo, useState } from 'react';

type Book = {
  id: string;
  title: string;
  author: string;
  isbn: string;
  availableCopies: number;
};

type BookDraft = Omit<Book, 'id'>;

const storageKeys = {
  books: 'biblioteca-digital-books',
  apiBaseUrl: 'biblioteca-digital-api-base-url',
};

const seedBooks: Book[] = [
  {
    id: '1',
    title: 'Clean Architecture',
    author: 'Robert C. Martin',
    isbn: '9780134494166',
    availableCopies: 4,
  },
  {
    id: '2',
    title: 'Designing Data-Intensive Applications',
    author: 'Martin Kleppmann',
    isbn: '9781449373320',
    availableCopies: 2,
  },
  {
    id: '3',
    title: 'Building Microservices',
    author: 'Sam Newman',
    isbn: '9781491950357',
    availableCopies: 0,
  },
];

function readLocalBooks(): Book[] {
  const raw = localStorage.getItem(storageKeys.books);

  if (!raw) {
    return seedBooks;
  }

  try {
    const parsed = JSON.parse(raw) as Book[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : seedBooks;
  } catch {
    return seedBooks;
  }
}

function writeLocalBooks(books: Book[]) {
  localStorage.setItem(storageKeys.books, JSON.stringify(books));
}

function createEmptyDraft(): BookDraft {
  return {
    title: '',
    author: '',
    isbn: '',
    availableCopies: 1,
  };
}

function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/$/, '');
}

async function fetchBooks(apiBaseUrl: string): Promise<Book[]> {
  const response = await fetch(`${apiBaseUrl}/books`);

  if (!response.ok) {
    throw new Error('No se pudo cargar el catálogo desde la API.');
  }

  return (await response.json()) as Book[];
}

async function persistBook(apiBaseUrl: string, draft: BookDraft, id?: string): Promise<Book> {
  const response = await fetch(id ? `${apiBaseUrl}/books/${id}` : `${apiBaseUrl}/books`, {
    method: id ? 'PUT' : 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(draft),
  });

  if (!response.ok) {
    throw new Error('No se pudo guardar el libro.');
  }

  return (await response.json()) as Book;
}

async function deleteBook(apiBaseUrl: string, id: string): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/books/${id}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error('No se pudo eliminar el libro.');
  }
}

async function requestLoan(apiBaseUrl: string, bookId: string): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/loans`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ bookId }),
  });

  if (!response.ok) {
    throw new Error('No se pudo solicitar el préstamo.');
  }
}

const architecturePoints = [
  {
    title: 'Frontend estático',
    description: 'Aplicación React compilada para ser publicada en S3 y distribuida mediante CloudFront.',
  },
  {
    title: 'Backend desacoplado',
    description: 'El frontend consume el servicio HTTP expuesto por el ALB público sin acoplarse a la red interna.',
  },
  {
    title: 'Eventos con NATS',
    description: 'El caso de uso se apoya en eventos para solicitar y confirmar préstamos de manera asíncrona.',
  },
  {
    title: 'Descubrimiento interno',
    description: 'La comunicación privada del backend usa Cloud Map y DNS interno, evitando direcciones IP fijas.',
  },
];

const projectFlow = [
  'Frontend en CloudFront carga el catálogo y el formulario de libros.',
  'El usuario crea o edita un libro desde el CRUD básico.',
  'La solicitud de préstamo se envía al backend expuesto por el ALB.',
  'Los microservicios procesan el evento en NATS y actualizan el resultado.',
  'El frontend refresca el catálogo y muestra el estado final al usuario.',
];

export default function App() {
  const [books, setBooks] = useState<Book[]>(() => readLocalBooks());
  const [apiBaseUrl, setApiBaseUrl] = useState(() => {
    return normalizeBaseUrl(localStorage.getItem(storageKeys.apiBaseUrl) ?? import.meta.env.VITE_API_BASE_URL ?? '');
  });
  const [activeView, setActiveView] = useState<'resumen' | 'proyecto' | 'integracion' | 'crud' | 'catalogo'>('resumen');
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Modo local activo. Configura la URL del ALB para conectar con AWS.');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<BookDraft>(createEmptyDraft());

  const availableCopies = useMemo(() => books.reduce((sum, book) => sum + book.availableCopies, 0), [books]);
  const lowStockCount = useMemo(() => books.filter((book) => book.availableCopies <= 1).length, [books]);

  useEffect(() => {
    if (apiBaseUrl) {
      localStorage.setItem(storageKeys.apiBaseUrl, apiBaseUrl);
    } else {
      localStorage.removeItem(storageKeys.apiBaseUrl);
    }
  }, [apiBaseUrl]);

  async function syncFromBackend(nextBaseUrl = apiBaseUrl) {
    const normalized = normalizeBaseUrl(nextBaseUrl);

    if (!normalized) {
      setBooks(readLocalBooks());
      setStatusMessage('Modo local activo.');
      return;
    }

    setIsSyncing(true);
    try {
      const remoteBooks = await fetchBooks(normalized);
      setBooks(remoteBooks);
      setStatusMessage(`Catálogo sincronizado desde ${normalized}.`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Error desconocido al sincronizar.');
    } finally {
      setIsSyncing(false);
    }
  }

  useEffect(() => {
    void syncFromBackend(apiBaseUrl);
  }, []);

  function resetForm() {
    setEditingId(null);
    setDraft(createEmptyDraft());
  }

  function startEdit(book: Book) {
    setEditingId(book.id);
    setDraft({
      title: book.title,
      author: book.author,
      isbn: book.isbn,
      availableCopies: book.availableCopies,
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextDraft: BookDraft = {
      title: draft.title.trim(),
      author: draft.author.trim(),
      isbn: draft.isbn.trim(),
      availableCopies: Number(draft.availableCopies),
    };

    if (!nextDraft.title || !nextDraft.author || !nextDraft.isbn) {
      setStatusMessage('Completa título, autor e ISBN.');
      return;
    }

    if (nextDraft.availableCopies < 0) {
      setStatusMessage('La cantidad de ejemplares disponibles no puede ser negativa.');
      return;
    }

    if (apiBaseUrl) {
      try {
        const savedBook = await persistBook(apiBaseUrl, nextDraft, editingId ?? undefined);
        setBooks((current) => {
          const exists = current.some((book) => book.id === savedBook.id);
          const nextBooks = exists
            ? current.map((book) => (book.id === savedBook.id ? savedBook : book))
            : [savedBook, ...current];
          writeLocalBooks(nextBooks);
          return nextBooks;
        });
        setStatusMessage(editingId ? 'Libro actualizado en el backend.' : 'Libro creado en el backend.');
        resetForm();
        return;
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'No se pudo guardar el libro.');
        return;
      }
    }

    setBooks((current) => {
      const nextBooks = editingId
        ? current.map((book) =>
            book.id === editingId
              ? { ...book, ...nextDraft, id: editingId }
              : book,
          )
        : [
            {
              id: crypto.randomUUID(),
              ...nextDraft,
            },
            ...current,
          ];

      writeLocalBooks(nextBooks);
      return nextBooks;
    });
    setStatusMessage(editingId ? 'Libro actualizado en modo local.' : 'Libro agregado en modo local.');
    resetForm();
  }

  async function handleDelete(id: string) {
    if (!window.confirm('¿Eliminar este libro del catálogo?')) {
      return;
    }

    if (apiBaseUrl) {
      try {
        await deleteBook(apiBaseUrl, id);
        setBooks((current) => {
          const nextBooks = current.filter((book) => book.id !== id);
          writeLocalBooks(nextBooks);
          return nextBooks;
        });
        setStatusMessage('Libro eliminado del backend.');
        return;
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'No se pudo eliminar el libro.');
        return;
      }
    }

    setBooks((current) => {
      const nextBooks = current.filter((book) => book.id !== id);
      writeLocalBooks(nextBooks);
      return nextBooks;
    });
    setStatusMessage('Libro eliminado en modo local.');
  }

  async function handleLoan(book: Book) {
    if (book.availableCopies < 1) {
      setStatusMessage('No hay ejemplares disponibles para prestar.');
      return;
    }

    if (apiBaseUrl) {
      try {
        await requestLoan(apiBaseUrl, book.id);
        setStatusMessage(`Solicitud de préstamo enviada para "${book.title}".`);
        await syncFromBackend(apiBaseUrl);
        return;
      } catch (error) {
        setStatusMessage(error instanceof Error ? error.message : 'No se pudo solicitar el préstamo.');
        return;
      }
    }

    setBooks((current) => {
      const nextBooks = current.map((item) =>
        item.id === book.id ? { ...item, availableCopies: item.availableCopies - 1 } : item,
      );
      writeLocalBooks(nextBooks);
      return nextBooks;
    });
    setStatusMessage(`Préstamo simulado para "${book.title}".`);
  }

  return (
    <main className="app-shell">
      <header className="page-header">
        <div>
          <span className="page-label">Entrega académica · Frontend</span>
          <h1>Biblioteca Digital · Grupo 1</h1>
        </div>
        <div className="page-chips">
          <span>Grupo 1</span>
          <span>CRUD de libros</span>
          <span>Préstamos</span>
        </div>
      </header>

      <nav className="view-switcher" aria-label="Secciones del proyecto">
        {[
          ['resumen', 'Contexto'],
          ['proyecto', 'Arquitectura'],
          ['integracion', 'Integración'],
          ['crud', 'Formulario'],
          ['catalogo', 'Catálogo'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={activeView === key ? 'view-button view-button-active' : 'view-button'}
            onClick={() => setActiveView(key as typeof activeView)}
          >
            {label}
          </button>
        ))}
      </nav>


      {activeView === 'resumen' && (
        <section className="hero-card section-view">
          <div className="hero-copy">
            <span className="eyebrow">Grupo 1 · Biblioteca Digital</span>
            <h1>Interfaz para gestionar el catálogo y registrar préstamos.</h1>
            <p>
              Esta interfaz presenta el caso de uso de biblioteca con un CRUD básico sobre libros y una acción de
              solicitud de préstamo. Puede utilizarse en modo local o conectarse al servicio <strong>catalog</strong>
              detrás del ALB.
            </p>
            <div className="status-bar" aria-live="polite">
              <span>{statusMessage}</span>
              {isSyncing ? <span className="pill pill-warn">Sincronizando</span> : <span className="pill">Listo</span>}
            </div>
          </div>

          <div className="hero-metrics">
            <article>
              <strong>{books.length}</strong>
              <span>Libros en catálogo</span>
            </article>
            <article>
              <strong>{availableCopies}</strong>
              <span>Ejemplares disponibles</span>
            </article>
            <article>
              <strong>{lowStockCount}</strong>
              <span>Libros con bajo stock</span>
            </article>
          </div>
        </section>
      )}

      {activeView === 'proyecto' && (
        <section className="stacked-view">
          <article className="panel info-panel accent-panel section-view">
            <div className="panel-heading compact-heading">
              <div>
                <span className="section-kicker">Arquitectura</span>
                <h2>Descripción general de la solución</h2>
              </div>
            </div>
            <p>
              El frontend se publica como contenido estático y consume la API expuesta por el ALB. El backend resuelve
              el dominio de biblioteca mediante microservicios y eventos con NATS.
            </p>
            <div className="info-list">
              {architecturePoints.map((point) => (
                <div className="info-item" key={point.title}>
                  <h3>{point.title}</h3>
                  <p>{point.description}</p>
                </div>
              ))}
            </div>
          </article>

          <section className="panel flow-panel section-view">
            <div className="panel-heading">
              <div>
                <span className="section-kicker">Flujo de uso</span>
                <h2>Secuencia funcional de la interfaz</h2>
              </div>
              <span>{projectFlow.length} pasos</span>
            </div>
            <div className="flow-grid">
              {projectFlow.map((step, index) => (
                <article className="flow-card" key={step}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <p>{step}</p>
                </article>
              ))}
            </div>
          </section>
        </section>
      )}

      {activeView === 'integracion' && (
        <section className="stacked-view">
          <aside className="panel settings-panel section-view">
            <div className="panel-heading compact-heading">
              <div>
                <span className="section-kicker">Conexión API</span>
                <h2>Configuración del backend</h2>
              </div>
            </div>
            <p>Configure la URL pública del backend para consumir el catálogo cuando el despliegue en AWS esté listo.</p>
            <label htmlFor="api-base-url">Base URL del backend</label>
            <input
              id="api-base-url"
              value={apiBaseUrl}
              onChange={(event) => setApiBaseUrl(normalizeBaseUrl(event.target.value))}
              placeholder="https://api.tu-dominio.com"
            />
            <div className="button-row">
              <button type="button" onClick={() => void syncFromBackend(apiBaseUrl)}>
                Sincronizar catálogo
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setApiBaseUrl('');
                  setBooks(readLocalBooks());
                  setStatusMessage('Modo local activado.');
                }}
              >
                Volver a local
              </button>
            </div>

            <div className="notes-block">
              <h3>Notas técnicas</h3>
              <ul className="notes">
                <li>GET /books para leer el catálogo.</li>
                <li>POST /books y PUT /books/:id para mantener el CRUD.</li>
                <li>POST /loans para disparar el flujo NATS de préstamo.</li>
              </ul>
            </div>
          </aside>

          <footer className="page-footer section-view">
            <div>
              <strong>Despliegue previsto</strong>
              <p>Frontend estático en S3 + CloudFront, backend separado detrás de ALB y comunicación por API pública.</p>
            </div>
            <div>
              <strong>Entidad principal</strong>
              <p>Libros del catálogo: título, autor, ISBN y ejemplares disponibles.</p>
            </div>
          </footer>
        </section>
      )}

      {activeView === 'crud' && (
        <section className="panel form-panel section-view">
          <div className="panel-heading compact-heading">
            <div>
              <span className="section-kicker">CRUD principal</span>
              <h2>{editingId ? 'Editar libro' : 'Nuevo libro'}</h2>
            </div>
            <button type="button" className="ghost" onClick={resetForm}>
              Limpiar
            </button>
          </div>

          <form onSubmit={handleSubmit} className="book-form">
            <label>
              Título
              <input
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                placeholder="Introducción al libro"
              />
            </label>
            <label>
              Autor
              <input
                value={draft.author}
                onChange={(event) => setDraft({ ...draft, author: event.target.value })}
                placeholder="Nombre del autor"
              />
            </label>
            <label>
              ISBN
              <input
                value={draft.isbn}
                onChange={(event) => setDraft({ ...draft, isbn: event.target.value })}
                placeholder="978..."
              />
            </label>
            <div className="dual-grid">
              <label>
                Ejemplares disponibles
                <input
                  type="number"
                  min="0"
                  value={draft.availableCopies}
                  onChange={(event) => setDraft({ ...draft, availableCopies: Number(event.target.value) })}
                />
              </label>
            </div>
            <button type="submit">{editingId ? 'Guardar cambios' : 'Agregar libro'}</button>
          </form>
        </section>
      )}

      {activeView === 'catalogo' && (
        <section className="panel catalog-panel section-view">
          <div className="panel-heading compact-heading">
            <div>
              <span className="section-kicker">Catálogo</span>
              <h2>Libros disponibles para préstamo</h2>
            </div>
            <span>{books.length} registros</span>
          </div>
          <div className="catalog-list">
            {books.map((book) => (
              <article className="book-card" key={book.id}>
                <div>
                  <div className="book-topline">
                    <h3>{book.title}</h3>
                    <span className={book.availableCopies > 0 ? 'badge' : 'badge badge-danger'}>
                      {book.availableCopies > 0 ? 'Disponible' : 'Agotado'}
                    </span>
                  </div>
                  <p>
                    {book.author} · ISBN {book.isbn}
                  </p>
                  <div className="book-stats">
                    <span>{book.availableCopies} disponibles</span>
                  </div>
                </div>
                <div className="button-row">
                  <button type="button" onClick={() => startEdit(book)}>
                    Editar
                  </button>
                  <button type="button" className="ghost" onClick={() => void handleLoan(book)}>
                    Pedir préstamo
                  </button>
                  <button type="button" className="danger" onClick={() => void handleDelete(book.id)}>
                    Eliminar
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
