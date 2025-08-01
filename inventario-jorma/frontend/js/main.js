// Importar funciones de Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { 
    getAuth, 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { 
    getFirestore, 
    collection, 
    addDoc, 
    doc, 
    getDoc,
    setDoc, 
    deleteDoc, 
    onSnapshot,
    query,
    serverTimestamp,
    orderBy
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// --- CONFIGURACIÓN E INICIALIZACIÓN ---

const firebaseConfig = {
    apiKey: "AIzaSyB7EMKWF2Nhs_SCWJH2kO2xMJyy_3RV1hk",
    authDomain: "inventariojorma.firebaseapp.com",
    projectId: "inventariojorma",
    storageBucket: "inventariojorma.appspot.com",
    messagingSenderId: "561963694601",
    appId: "1:561963694601:web:57e02992684211b96f16d8"
};

const appId = 'inventariojorma'; // Usar el project ID directamente para consistencia.

// Inicializar Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let currentUser = null;
let productsUnsubscribe = null;
let movementsUnsubscribe = null;

// --- LÓGICA DE AUTENTICACIÓN ---

onAuthStateChanged(auth, async (user) => {
    const loadingView = document.getElementById('loading-view');
    loadingView.style.display = 'none';

    if (user) {
        // Usuario está logueado
        currentUser = user;
        document.getElementById('user-email-display').textContent = user.email;
        showView('main-content');
        navigateTo('dashboard-view');
        
        // Iniciar listeners de la base de datos
        listenToProducts();
        listenToMovements();

    } else {
        // Usuario no está logueado
        currentUser = null;
        showView('auth-view');
        if (productsUnsubscribe) productsUnsubscribe();
        if (movementsUnsubscribe) movementsUnsubscribe();
    }
});

// Registro de usuario
document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('register-name').value;
    const email = document.getElementById('register-email').value;
    const password = document.getElementById('register-password').value;

    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        showAlert("Registro Exitoso", `Bienvenido, ${name}. Ahora puedes iniciar sesión.`);
        showLoginForm();
    } catch (error) {
        console.error("Error en el registro:", error);
        showAlert("Error de Registro", getFirebaseErrorMessage(error));
    }
});

// Inicio de sesión
document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;

    try {
        await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
        console.error("Error en el inicio de sesión:", error);
        showAlert("Error de Inicio de Sesión", getFirebaseErrorMessage(error));
    }
});

// Cerrar sesión
document.getElementById('logout-button').addEventListener('click', async () => {
    try {
        await signOut(auth);
    } catch (error) {
        console.error("Error al cerrar sesión:", error);
        showAlert("Error", "No se pudo cerrar la sesión.");
    }
});

// --- LÓGICA DE FIRESTORE (CRUD Y LISTENERS) ---

function getCollectionPath(collectionName) {
    if (!currentUser) throw new Error("Usuario no autenticado.");
    return `artifacts/${appId}/users/${currentUser.uid}/${collectionName}`;
}

// Escuchar cambios en productos en tiempo real
function listenToProducts() {
    if (productsUnsubscribe) productsUnsubscribe();
    const productsCollection = collection(db, getCollectionPath('products'));
    const q = query(productsCollection, orderBy("nombre"));
    productsUnsubscribe = onSnapshot(q, (snapshot) => {
        const products = [];
        snapshot.forEach(doc => {
            products.push({ id: doc.id, ...doc.data() });
        });
        renderProductsTable(products);
        updateDashboard(products);
    }, (error) => {
        console.error("Error al escuchar productos:", error);
        showAlert("Error de Base de Datos", "No se pudieron cargar los productos.");
    });
}

// Escuchar cambios en historial en tiempo real
function listenToMovements() {
     if (movementsUnsubscribe) movementsUnsubscribe();
     const movementsCollection = collection(db, getCollectionPath('movements'));
     const q = query(movementsCollection, orderBy("fecha", "desc"));
     movementsUnsubscribe = onSnapshot(q, (snapshot) => {
        const movements = [];
        snapshot.forEach(doc => {
            movements.push({ id: doc.id, ...doc.data() });
        });
        renderMovementsTable(movements);
     }, (error) => {
        console.error("Error al escuchar movimientos:", error);
        showAlert("Error de Base de Datos", "No se pudo cargar el historial.");
     });
}

// Guardar o actualizar un producto
document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const productId = document.getElementById('product-id').value;
    const productData = {
        sku: document.getElementById('product-sku').value,
        nombre: document.getElementById('product-name').value,
        precio: parseFloat(document.getElementById('product-price').value),
        stock: parseInt(document.getElementById('product-stock').value),
        stockMinimo: parseInt(document.getElementById('product-min-stock').value),
        fechaCaducidad: document.getElementById('product-expiration-date').value
    };

    try {
        if (productId) { // Actualizar
            const productRef = doc(db, getCollectionPath('products'), productId);
            const docSnap = await getDoc(productRef);
            const stockPrevio = docSnap.exists() ? docSnap.data().stock : 0;
            
            await setDoc(productRef, { ...productData, fechaActualizacion: serverTimestamp() }, { merge: true });

            if (productData.stock !== stockPrevio) {
                const cantidad = productData.stock - stockPrevio;
                await addMovement(productId, productData.sku, cantidad > 0 ? 'entrada' : 'salida', Math.abs(cantidad));
            }
            showAlert("Éxito", "Producto actualizado correctamente.");
        } else { // Crear
            const docRef = await addDoc(collection(db, getCollectionPath('products')), {
                ...productData,
                fechaCreacion: serverTimestamp(),
                fechaActualizacion: serverTimestamp()
            });
            await addMovement(docRef.id, productData.sku, 'entrada', productData.stock);
            showAlert("Éxito", "Producto agregado correctamente.");
        }
        closeProductModal();
    } catch (error) {
        console.error("Error al guardar producto:", error);
        showAlert("Error", "No se pudo guardar el producto.");
    }
});

// Eliminar un producto
async function deleteProduct(productId, sku) {
    showConfirm(
        'Confirmar Eliminación',
        `¿Estás seguro de que quieres eliminar el producto con SKU: ${sku}? Esta acción no se puede deshacer.`,
        async () => {
            try {
                await deleteDoc(doc(db, getCollectionPath('products'), productId));
                showAlert("Éxito", "Producto eliminado.");
            } catch (error) {
                console.error("Error al eliminar producto:", error);
                showAlert("Error", "No se pudo eliminar el producto.");
            }
        }
    );
}

// Añadir un movimiento al historial
async function addMovement(productId, productSku, type, quantity) {
    try {
        const productRef = doc(db, getCollectionPath('products'), productId);
        const docSnap = await getDoc(productRef);
        if (!docSnap.exists()) return;
        
        const productData = docSnap.data();
        const stockPrevio = type === 'entrada' ? productData.stock - quantity : productData.stock + quantity;

        await addDoc(collection(db, getCollectionPath('movements')), {
            idProducto: productId,
            productoSku: productSku,
            tipo: type,
            cantidad: quantity,
            stockPrevio: stockPrevio,
            stockNuevo: productData.stock,
            fecha: serverTimestamp(),
            responsable: currentUser.email
        });
    } catch (error) {
        console.error("Error al registrar movimiento:", error);
    }
}

// --- RENDERIZADO Y MANIPULACIÓN DEL DOM ---

function renderProductsTable(products) {
    const tbody = document.getElementById('products-table-body');
    tbody.innerHTML = '';
    if (products.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-gray-500">No hay productos en el inventario.</td></tr>`;
        return;
    }
    products.forEach(p => {
        const stockColor = p.stock <= p.stockMinimo ? 'text-red-600 font-bold' : 'text-gray-900';

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const expirationDate = p.fechaCaducidad ? new Date(p.fechaCaducidad + 'T00:00:00') : null;
        let dateColor = 'text-gray-700';
        let dateText = p.fechaCaducidad || 'N/A';

        if (expirationDate) {
            const timeDiff = expirationDate.getTime() - today.getTime();
            const dayDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));

            if (dayDiff < 0) {
                dateColor = 'text-red-600 font-bold';
                dateText = `${p.fechaCaducidad} (Vencido)`;
            } else if (dayDiff <= 7) {
                dateColor = 'text-amber-600 font-semibold';
            }
        }

        const row = `
            <tr class="hover:bg-gray-50">
                <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${p.sku}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-700">${p.nombre}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-700">$${p.precio.toFixed(2)}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm ${stockColor}">${p.stock}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm ${dateColor}">${dateText}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <button class="edit-btn text-indigo-600 hover:text-indigo-900 mr-3" data-id="${p.id}">Editar</button>
                    <button class="delete-btn text-red-600 hover:text-red-900" data-id="${p.id}" data-sku="${p.sku}">Eliminar</button>
                </td>
            </tr>
        `;
        tbody.innerHTML += row;
    });
    
    tbody.querySelectorAll('.edit-btn').forEach(btn => btn.addEventListener('click', (e) => openEditProductModal(e.target.dataset.id)));
    tbody.querySelectorAll('.delete-btn').forEach(btn => btn.addEventListener('click', (e) => deleteProduct(e.target.dataset.id, e.target.dataset.sku)));
}

function renderMovementsTable(movements) {
    const tbody = document.getElementById('history-table-body');
    tbody.innerHTML = '';
     if (movements.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-gray-500">No hay movimientos registrados.</td></tr>`;
        return;
    }
    movements.forEach(m => {
        const typeClass = m.tipo === 'entrada' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800';
        const row = `
            <tr class="hover:bg-gray-50">
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-700">${m.fecha ? m.fecha.toDate().toLocaleString() : '...'}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${m.productoSku}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm">
                    <span class="px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${typeClass}">
                        ${m.tipo}
                    </span>
                </td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-700">${m.cantidad}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">${m.responsable}</td>
            </tr>
        `;
        tbody.innerHTML += row;
    });
}

function updateDashboard(products) {
    const totalProducts = products.length;
    const lowStockItems = products.filter(p => p.stock <= p.stockMinimo).length;
    const totalValue = products.reduce((sum, p) => sum + (p.precio * p.stock), 0);

    document.getElementById('total-products').textContent = totalProducts;
    document.getElementById('low-stock-items').textContent = lowStockItems;
    document.getElementById('total-inventory-value').textContent = `$${totalValue.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// --- MANEJO DE VISTAS Y MODALES ---

function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
    document.getElementById(viewId).style.display = 'block';
}

function navigateTo(pageId) {
    document.querySelectorAll('.page-view').forEach(p => p.style.display = 'none');
    document.getElementById(pageId).style.display = 'block';
    
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('bg-indigo-100', 'text-indigo-700');
        link.classList.add('text-gray-500', 'hover:bg-gray-100');
        if (link.dataset.view === pageId) {
            link.classList.add('bg-indigo-100', 'text-indigo-700');
            link.classList.remove('text-gray-500', 'hover:bg-gray-100');
        }
    });
}

document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo(e.target.dataset.view);
    });
});

function showLoginForm() {
    document.getElementById('register-form').classList.add('hidden');
    document.getElementById('login-form').classList.remove('hidden');
}

function showRegisterForm() {
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.remove('hidden');
}

document.getElementById('show-register-link').addEventListener('click', (e) => { e.preventDefault(); showRegisterForm(); });
document.getElementById('show-login-link').addEventListener('click', (e) => { e.preventDefault(); showLoginForm(); });

function openProductModal() {
    document.getElementById('product-form').reset();
    document.getElementById('product-id').value = '';
    document.getElementById('modal-title').textContent = 'Agregar Nuevo Producto';
    document.getElementById('product-modal').classList.remove('hidden');
}

async function openEditProductModal(productId) {
    try {
        const productRef = doc(db, getCollectionPath('products'), productId);
        const docSnap = await getDoc(productRef);
        if (docSnap.exists()) {
            const data = docSnap.data();
            document.getElementById('product-id').value = productId;
            document.getElementById('product-sku').value = data.sku;
            document.getElementById('product-name').value = data.nombre;
            document.getElementById('product-price').value = data.precio;
            document.getElementById('product-stock').value = data.stock;
            document.getElementById('product-min-stock').value = data.stockMinimo;
            document.getElementById('product-expiration-date').value = data.fechaCaducidad || '';
            document.getElementById('modal-title').textContent = 'Editar Producto';
            document.getElementById('product-modal').classList.remove('hidden');
        }
    } catch (error) {
        showAlert("Error", "No se pudo cargar la información del producto.");
    }
}

function closeProductModal() {
    document.getElementById('product-modal').classList.add('hidden');
}

document.getElementById('add-product-button').addEventListener('click', openProductModal);
document.getElementById('cancel-product-modal').addEventListener('click', closeProductModal);

function showAlert(title, message) {
    document.getElementById('alert-title').textContent = title;
    document.getElementById('alert-message').textContent = message;
    document.getElementById('alert-modal').classList.remove('hidden');
}

document.getElementById('alert-ok-button').addEventListener('click', () => {
    document.getElementById('alert-modal').classList.add('hidden');
});

// --- Lógica para Modal de Confirmación ---
function showConfirm(title, message, onConfirm) {
    const confirmModal = document.getElementById('confirm-modal');
    const confirmTitle = document.getElementById('confirm-title');
    const confirmMessage = document.getElementById('confirm-message');
    const confirmOkButton = document.getElementById('confirm-ok-button');
    const confirmCancelButton = document.getElementById('confirm-cancel-button');

    confirmTitle.textContent = title;
    confirmMessage.textContent = message;

    const newOkButton = confirmOkButton.cloneNode(true);
    confirmOkButton.parentNode.replaceChild(newOkButton, confirmOkButton);
    
    const closeConfirmModal = () => confirmModal.classList.add('hidden');

    newOkButton.addEventListener('click', () => {
        onConfirm();
        closeConfirmModal();
    });

    confirmCancelButton.addEventListener('click', closeConfirmModal, { once: true });
    
    confirmModal.classList.remove('hidden');
}

function getFirebaseErrorMessage(error) {
    switch (error.code) {
        case 'auth/api-key-not-valid':
            return 'La clave API de Firebase no es válida. Asegúrate de que la configuración de tu proyecto sea correcta.';
        case 'auth/operation-not-allowed':
            return 'La autenticación por Correo/Contraseña no está habilitada. Ve a tu Consola de Firebase > Authentication > Sign-in method y activa este proveedor.';
        case 'auth/user-not-found':
            return 'No se encontró ningún usuario con ese correo electrónico.';
        case 'auth/wrong-password':
            return 'La contraseña es incorrecta.';
        case 'auth/email-already-in-use':
            return 'Este correo electrónico ya está registrado.';
        case 'auth/weak-password':
            return 'La contraseña debe tener al menos 6 caracteres.';
        default:
            return 'Ocurrió un error inesperado. Por favor, inténtalo de nuevo.';
    }
}
