import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, onSnapshot, query, doc, deleteDoc, setDoc, getDocs } from 'firebase/firestore';
import { setLogLevel } from 'firebase/firestore';

setLogLevel('debug');

const UserManagerPage = () => {
    // --- Global Setup Access (Required for Canvas Environment) ---
    // These variables are injected globally by the platform.
    const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
    const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
    const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

    // --- State Management ---
    const [db, setDb] = useState(null);
    const [auth, setAuth] = useState(null);
    const [userId, setUserId] = useState(null);
    const [allUsers, setAllUsers] = useState([]);
    const [filteredUsers, setFilteredUsers] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [userToDelete, setUserToDelete] = useState(null);

    // --- 1. Firebase Initialization and Authentication ---
    useEffect(() => {
        if (!firebaseConfig) {
            setError('Firebase configuration missing.');
            setIsLoading(false);
            return;
        }

        const appInstance = initializeApp(firebaseConfig);
        const authInstance = getAuth(appInstance);
        const dbInstance = getFirestore(appInstance);

        setAuth(authInstance);
        setDb(dbInstance);

        async function authenticate() {
            try {
                if (initialAuthToken) {
                    await signInWithCustomToken(authInstance, initialAuthToken);
                } else {
                    await signInAnonymously(authInstance);
                }
                const currentUserId = authInstance.currentUser?.uid || crypto.randomUUID();
                setUserId(currentUserId);
                console.log('Authentication successful. User ID:', currentUserId);
            } catch (authError) {
                console.error("Authentication failed:", authError);
                setError('Authentication failed. Check console for details.');
                setIsLoading(false);
            }
        }

        authenticate();
    }, [firebaseConfig, initialAuthToken]); // Runs only on component mount

    // --- Data Mapping Helper ---
    const mapUserDoc = (doc) => {
        const data = doc.data();
        return {
            id: doc.id,
            name: data.name || 'N/A',
            email: data.email || 'N/A',
            role: data.role || 'User',
            imageUrl: data.imageUrl || `https://placehold.co/100x100/4F46E5/ffffff?text=${(data.name || 'U').charAt(0).toUpperCase()}`,
        };
    };

    // --- 2. Live Data Listener (Firestore) ---
    useEffect(() => {
        if (!db || !userId) return; 

        // Uses the public collection path for shared team management data
        const usersCollectionRef = collection(db, `artifacts/${appId}/public/data/users`);
        const q = query(usersCollectionRef);

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const fetchedUsers = [];
            snapshot.forEach((doc) => {
                fetchedUsers.push(mapUserDoc(doc));
            });
            
            setAllUsers(fetchedUsers);
            setIsLoading(false);
            
            // Re-apply filters whenever new data arrives
            // We pass the new users list to ensure we filter the most recent data
            const search = searchTerm;
            const role = roleFilter;
            
            const filtered = fetchedUsers.filter(user => {
                const matchesRole = !role || user.role === role;
                const matchesSearch = 
                    user.name.toLowerCase().includes(search.toLowerCase().trim()) ||
                    user.email.toLowerCase().includes(search.toLowerCase().trim()) ||
                    user.role.toLowerCase().includes(search.toLowerCase().trim());
                return matchesRole && matchesSearch;
            });
            setFilteredUsers(filtered);

        }, (listenError) => {
            console.error("Error loading users:", listenError);
            setError('An error occurred while loading users.');
            setIsLoading(false);
        });

        // Cleanup the listener on component unmount
        return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, userId, appId]); 

    // --- 3. Filtering Logic (Updates when search/role inputs change) ---
    useEffect(() => {
        // This effect runs whenever searchTerm or roleFilter state changes
        const filtered = allUsers.filter(user => {
            // 1. Role Filter Check
            const matchesRole = !roleFilter || user.role === roleFilter;

            // 2. Search Term Check
            const matchesSearch = 
                user.name.toLowerCase().includes(searchTerm.toLowerCase().trim()) ||
                user.email.toLowerCase().includes(searchTerm.toLowerCase().trim()) ||
                user.role.toLowerCase().includes(searchTerm.toLowerCase().trim());

            return matchesRole && matchesSearch;
        });
        setFilteredUsers(filtered);
    }, [searchTerm, roleFilter, allUsers]);

    // --- Delete Handlers ---

    const openDeleteModal = (user) => {
        setUserToDelete(user);
        setShowDeleteModal(true);
    };

    const closeDeleteModal = () => {
        setUserToDelete(null);
        setShowDeleteModal(false);
    };

    const confirmDelete = async () => {
        if (!userToDelete || !db) return;

        const userIdToDelete = userToDelete.id;
        setUserToDelete(prev => ({ ...prev, isDeleting: true }));

        try {
            const usersCollectionRef = collection(db, `artifacts/${appId}/public/data/users`);
            const userDocRef = doc(usersCollectionRef, userIdToDelete);
            await deleteDoc(userDocRef);
            console.log("User successfully deleted:", userIdToDelete);
            closeDeleteModal(); 
        } catch (err) {
            console.error("Error deleting user:", err);
            // In a real app, this should be a custom modal
            alert(`Failed to delete user: ${err.message}`); 
        } finally {
            setUserToDelete(null);
        }
    };

    // --- Seed Demo Data (Runs once after auth is ready and if collection is empty) ---
    const seedDemoData = useCallback(async () => {
        if (!db || !userId) return;

        const usersCollectionRef = collection(db, `artifacts/${appId}/public/data/users`);
        const snapshot = await getDocs(usersCollectionRef);

        if (!snapshot.empty) {
            console.log("Users collection already contains data. Skipping seeding.");
            return;
        }
        
        console.log("Users collection is empty. Seeding demo data...");

        const demoUsers = [
            { name: 'Alice Johnson', email: 'alice.j@corp.com', role: 'Admin' },
            { name: 'Bob Smith', email: 'bob.s@corp.com', role: 'Manager' },
            { name: 'Charlie Brown', email: 'charlie.b@corp.com', role: 'User' },
            { name: 'Dana Scully', email: 'dana.s@corp.com', role: 'User' },
            { name: 'Evan Peters', email: 'evan.p@corp.com', role: 'Manager' },
        ];

        for (const user of demoUsers) {
            const newDocRef = doc(usersCollectionRef);
            await setDoc(newDocRef, user);
        }
        console.log("Demo data successfully seeded.");
    }, [db, userId, appId]);

    // Run seeding once after authentication is complete
    useEffect(() => {
        if (db && userId) {
            seedDemoData();
        }
    }, [db, userId, seedDemoData]);

    // --- Component for a single User Card ---
    const UserCard = ({ user }) => {
        const roleColor = {
            'Admin': 'bg-red-100 text-red-800 border-red-500',
            'Manager': 'bg-yellow-100 text-yellow-800 border-yellow-500',
            'User': 'bg-blue-100 text-blue-800 border-blue-500'
        }[user.role] || 'bg-gray-100 text-gray-800 border-gray-500';

        return (
            <div className={`card bg-white rounded-xl p-5 shadow-md flex items-center space-x-4 border-l-4 ${roleColor} hover:shadow-lg hover:border-l-8 transition duration-300`}>
                <img src={user.imageUrl} alt={user.name} 
                     className="w-16 h-16 object-cover rounded-full shadow-inner"
                     onError={(e) => { e.target.onerror = null; e.target.src = `https://placehold.co/100x100/4F46E5/ffffff?text=${user.name.charAt(0).toUpperCase()}`}}/>
                <div className="flex-1 min-w-0">
                    <p className="text-xl font-semibold truncate text-gray-900">{user.name}</p>
                    <p className="text-sm text-gray-500 truncate mb-1">{user.email}</p>
                    <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${roleColor.split(' ')[0]} ${roleColor.split(' ')[1]} shadow-sm`}>
                        {user.role}
                    </span>
                </div>
                <button 
                    onClick={() => openDeleteModal(user)}
                    className="p-2 text-red-500 hover:text-red-700 rounded-full transition duration-150 hover:bg-red-50"
                    aria-label={`Delete user ${user.name}`}
                >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                </button>
            </div>
        );
    };


    return (
        <div className="min-h-screen p-4 md:p-8 bg-gray-50 font-sans">
            <header className="mb-8">
                <h1 className="text-4xl font-extrabold text-gray-900 mb-2">Team Management</h1>
                <p className="text-gray-600">View and manage your team members and their access roles.</p>
            </header>

            {/* Current User ID Display (Important for Firestore) */}
            <div className="mb-4 p-3 bg-indigo-50 rounded-lg text-sm text-indigo-700 break-words shadow-inner">
                <span className="font-semibold">Current Authenticated ID:</span> {userId || 'Authenticating...'}
            </div>


            {/* Search and Filter Controls */}
            <div className="flex flex-col md:flex-row gap-4 mb-6">
                <div className="relative flex-1">
                    <input 
                        type="text" 
                        id="searchInput" 
                        placeholder="Search by name, email, or role..."
                        className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-150 shadow-sm"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    <svg className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                </div>
                <div className="md:w-48">
                    <select 
                        id="roleFilter"
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-150 shadow-sm"
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                    >
                        <option value="">All Roles</option>
                        <option value="Admin">Admin</option>
                        <option value="Manager">Manager</option>
                        <option value="User">User</option>
                    </select>
                </div>
            </div>
            
            {/* User List Area */}
            <div className="bg-white p-6 rounded-xl shadow-2xl">
                <h2 className="text-2xl font-semibold text-gray-800 mb-4">Team Members ({filteredUsers.length})</h2>
                
                {/* Loading and Error States */}
                {isLoading && (
                    <div className="text-center py-8 text-blue-500 font-medium">Connecting to database...</div>
                )}
                {error && (
                    <div className="text-center py-8 text-red-500 font-medium">{error}</div>
                )}
                
                {!isLoading && !error && filteredUsers.length === 0 && allUsers.length > 0 && (
                    <div className="text-center py-8 text-gray-500 font-medium">No users match your current search and filter criteria. Try changing the filters.</div>
                )}

                {!isLoading && !error && allUsers.length === 0 && (
                    <div className="text-center py-8 text-gray-500 font-medium">No users found. Seeding demo data momentarily...</div>
                )}

                {/* User Cards Container */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {filteredUsers.map(user => (
                        <UserCard key={user.id} user={user} />
                    ))}
                </div>
            </div>

            {/* The Delete Confirmation Modal (React Component) */}
            {showDeleteModal && userToDelete && (
                <div className="fixed inset-0 bg-gray-900 bg-opacity-70 flex items-center justify-center p-4 z-50 transition duration-300">
                    <div className="bg-white p-6 rounded-xl shadow-2xl w-full max-w-sm transform scale-100 duration-300 border-t-4 border-red-600">
                        <h3 className="text-xl font-bold mb-4 text-red-600">Confirm Deletion</h3>
                        <p className="mb-6 text-gray-700">
                            Are you sure you want to delete the user: <span className="font-semibold text-gray-900">{userToDelete.name}</span>? This action cannot be undone.
                        </p>
                        <div className="flex justify-end space-x-3">
                            <button 
                                onClick={closeDeleteModal} 
                                className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition shadow-sm"
                            >
                                Cancel
                            </button>
                            <button 
                                onClick={confirmDelete} 
                                disabled={userToDelete.isDeleting}
                                className={`px-4 py-2 text-white rounded-lg transition shadow-md ${userToDelete.isDeleting ? 'bg-red-400 cursor-not-allowed' : 'bg-red-600 hover:bg-red-700'}`}
                            >
                                {userToDelete.isDeleting ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UserManagerPage;
