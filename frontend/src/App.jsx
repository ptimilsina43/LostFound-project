import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  setLogLevel,
} from 'firebase/firestore';
import {
  Search,
  Briefcase,
  Shield,
  Loader2,
  AlertTriangle,
  MapPin,
  Tag,
  Key,
  CheckCircle,
  XCircle,
  Users,
  Clock,
  UserCheck,
  UserX,
} from 'lucide-react';

// --- Global Variables (Provided by Canvas Environment) ---
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// --- CONFIGURATION ---
// IMPORTANT: Change this to your desired Admin User ID once authenticated.
// The current authenticated user ID is displayed at the bottom of the screen.
const ADMIN_UID = 'default-admin-uid-change-me';

// Firestore Collection Paths
const ITEMS_COLLECTION_PATH = `/artifacts/${appId}/public/data/foundItems`;
const CLAIMS_COLLECTION_PATH = `/artifacts/${appId}/public/data/pendingClaims`;

// Item Categories (Used in dropdowns)
const ITEM_CATEGORIES = [
  'Electronics',
  'Clothing',
  'Accessories',
  'Keys & Locks',
  'Documents/ID',
  'Books & Stationery',
  'Other',
];

// Utility function for exponential backoff retry logic (handles potential API throttling)
const withRetry = async (fn, retries = 5, delay = 1000) => {
  try {
    return await fn();
  } catch (error) {
    if (retries === 0) {
      throw error;
    }
    // console.log(`Retrying after ${delay}ms...`);
    await new Promise(resolve => setTimeout(resolve, delay));
    return withRetry(fn, retries - 1, delay * 2);
  }
};


// --- FIREBASE SERVICE HOOK ---
const useFirebase = () => {
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [systemError, setSystemError] = useState(null);

  useEffect(() => {
    // 1. Initialize Firebase App and Services
    if (!firebaseConfig || Object.keys(firebaseConfig).length === 0) {
      setSystemError('Firebase configuration is missing or empty. Cannot initialize SDK.');
      setIsAuthReady(true); // Treat as ready even with error to unblock UI
      return;
    }

    try {
      // setLogLevel('debug'); // Uncomment for detailed console logs
      const app = initializeApp(firebaseConfig);
      const firestore = getFirestore(app);
      const firebaseAuth = getAuth(app);

      setDb(firestore);
      setAuth(firebaseAuth);

      // 2. Handle Authentication
      const handleAuth = async (currentAuth) => {
        try {
          if (initialAuthToken) {
            await withRetry(() => signInWithCustomToken(currentAuth, initialAuthToken));
          } else {
            await withRetry(() => signInAnonymously(currentAuth));
          }
        } catch (error) {
          console.error('Firebase Auth failed:', error);
          setSystemError(`Authentication failed: ${error.message}`);
        }
      };

      handleAuth(firebaseAuth);

      // 3. Set up Auth State Listener
      const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
        setUserId(user ? user.uid : null);
        setIsAuthReady(true);
      });

      return () => unsubscribe();
    } catch (error) {
      console.error('System initialization failed:', error);
      setSystemError(`System initialization failed: ${error.message}`);
      setIsAuthReady(true);
    }
  }, []);

  // Determine if the current user is the Admin
  const isAdmin = useMemo(() => userId && userId === ADMIN_UID, [userId]);

  return { db, auth, userId, isAuthReady, isAdmin, systemError };
};

// --- DATA FETCHING HOOK ---
const useLostAndFoundData = (db, isAuthReady, userId) => {
  const [lostItems, setLostItems] = useState([]);
  const [pendingClaims, setPendingClaims] = useState([]);

  useEffect(() => {
    if (!db || !isAuthReady || !userId) return;

    // Listener for Found Items (Public Collection)
    const itemsQuery = query(collection(db, ITEMS_COLLECTION_PATH));
    const unsubscribeItems = onSnapshot(itemsQuery, (snapshot) => {
      const items = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
        timestamp: doc.data().timestamp?.toDate().toLocaleString() || 'N/A',
      }));
      setLostItems(items);
    }, (error) => {
      console.error('Error fetching lost items:', error);
    });

    // Listener for Pending Claims (Public Collection)
    const claimsQuery = query(collection(db, CLAIMS_COLLECTION_PATH));
    const unsubscribeClaims = onSnapshot(claimsQuery, (snapshot) => {
      const claims = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
        timestamp: doc.data().timestamp?.toDate().toLocaleString() || 'N/A',
      }));
      setPendingClaims(claims);
    }, (error) => {
      console.error('Error fetching pending claims:', error);
    });

    return () => {
      unsubscribeItems();
      unsubscribeClaims();
    };
  }, [db, isAuthReady, userId]);

  return { lostItems, pendingClaims };
};

// --- COMPONENTS ---

// 1. System Status/Error Component
const SystemStatus = ({ userId, isAdmin, error }) => (
  <div className="p-4 bg-white shadow-xl rounded-lg mt-4 border border-gray-100">
    {error && (
      <div className="flex items-center text-red-600 mb-2 font-semibold">
        <AlertTriangle className="w-5 h-5 mr-2" />
        System Error: {error}
      </div>
    )}
    <p className="text-xs text-gray-500 font-mono">
      App ID: <span className="text-gray-700">{appId}</span> | Current User ID: <span className="text-gray-700">{userId || 'Not Authenticated'}</span> | Admin Status: <span className={isAdmin ? 'text-green-600' : 'text-red-600'}>{isAdmin ? 'YES' : 'NO'}</span>
    </p>
    {!isAdmin && (
      <p className="text-xs text-indigo-500 mt-1">
        NOTE: To become Admin, set `ADMIN_UID` in `App.jsx` to match your User ID and rerun the app. (Currently set to '{ADMIN_UID}')
      </p>
    )}
  </div>
);

// 2. Navigation Bar
const NavButton = ({ icon: Icon, label, currentPage, setPage }) => (
  <button
    onClick={() => setPage(label.toLowerCase())}
    className={`p-3 rounded-full transition duration-200 ${
      currentPage === label.toLowerCase()
        ? 'bg-indigo-600 text-white shadow-lg'
        : 'bg-gray-100 text-gray-700 hover:bg-indigo-100 hover:text-indigo-600'
    }`}
    aria-label={label}
    title={label}
  >
    <Icon className="w-6 h-6" />
  </button>
);

const Navbar = ({ currentPage, setPage, isAdmin }) => (
  <div className="flex items-center justify-between p-6 bg-white shadow-md rounded-b-xl sticky top-0 z-10">
    <h1 className="text-3xl font-extrabold text-gray-900 flex items-center">
      Secure L&F System
    </h1>
    <div className="flex space-x-3">
      <NavButton icon={Search} label="Search" currentPage={currentPage} setPage={setPage} />
      <NavButton icon={Briefcase} label="Report" currentPage={currentPage} setPage={setPage} />
      {isAdmin && (
        <NavButton icon={Shield} label="Admin" currentPage={currentPage} setPage={setPage} />
      )}
    </div>
  </div>
);

// 3. Report Item Form Page
const ReportItemPage = ({ db, userId }) => {
  const [form, setForm] = useState({
    itemName: '',
    category: '',
    locationFound: '',
    publicDescription: '',
    privateSecret: '',
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState(''); // 'success' or 'error'

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!db || !userId) {
      setMessage('System not ready or user not authenticated.');
      setMessageType('error');
      return;
    }
    setLoading(true);
    setMessage('');

    const newItem = {
      ...form,
      reporterId: userId,
      timestamp: serverTimestamp(),
      isClaimed: false,
    };

    try {
      const itemsCollection = collection(db, ITEMS_COLLECTION_PATH);
      await withRetry(() => addDoc(itemsCollection, newItem));
      setForm({
        itemName: '',
        category: '',
        locationFound: '',
        publicDescription: '',
        privateSecret: '',
      });
      setMessage('Item successfully reported! Thank you for finding it.');
      setMessageType('success');
    } catch (error) {
      console.error('Error reporting item:', error);
      setMessage(`System initialization failed. Cannot report item. Error: ${error.message}`);
      setMessageType('error');
    } finally {
      setLoading(false);
    }
  };

  const renderMessage = () => {
    if (!message) return null;
    return (
      <div className={`p-3 rounded-lg flex items-center mb-6 shadow-md ${messageType === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
        {messageType === 'success' ? <CheckCircle className="w-5 h-5 mr-2" /> : <AlertTriangle className="w-5 h-5 mr-2" />}
        {message}
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto p-6 bg-white rounded-xl shadow-2xl mt-8">
      <h2 className="text-3xl font-bold text-gray-900 flex items-center mb-6 border-b pb-3">
        <Briefcase className="w-8 h-8 mr-3 text-indigo-600" /> Report a Found Item
      </h2>
      {renderMessage()}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Secret Detail Guidance */}
        <div className="p-4 bg-indigo-50 border-l-4 border-indigo-500 rounded-lg">
          <h3 className="text-lg font-semibold text-indigo-800">The Secret Detail is Crucial:</h3>
          <p className="text-sm text-indigo-700 mt-1">
            The **Brief Public Description** is visible to everyone. The **Unique Private Detail (Secret Key)** is **only visible to the Admin** and is used to verify the true owner's claim.
          </p>
        </div>

        {/* Public Details */}
        <div className="space-y-4 border p-4 rounded-lg bg-gray-50">
          <h4 className="text-xl font-semibold text-gray-700">Public Details (Visible in Search)</h4>
          <label className="block">
            <span className="text-gray-700 font-medium">Item Name *</span>
            <input
              type="text"
              name="itemName"
              value={form.itemName}
              onChange={handleChange}
              placeholder="E.g., Samsung Phone, Red Scarf"
              required
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-2"
            />
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-gray-700 font-medium">Category *</span>
              <select
                name="category"
                value={form.category}
                onChange={handleChange}
                required
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-2"
              >
                <option value="" disabled>Select Category</option>
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-gray-700 font-medium">Location Found *</span>
              <input
                type="text"
                name="locationFound"
                value={form.locationFound}
                onChange={handleChange}
                placeholder="E.g., Cafeteria table 4, Library 3rd Floor"
                required
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-2"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-gray-700 font-medium">Brief Public Description *</span>
            <textarea
              name="publicDescription"
              value={form.publicDescription}
              onChange={handleChange}
              placeholder="Describe the item's color, general size, and any public features."
              required
              rows="3"
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-2"
            ></textarea>
          </label>
        </div>

        {/* Private Detail (Secret Key) */}
        <div className="space-y-4 border border-indigo-300 p-4 rounded-lg bg-indigo-50">
          <h4 className="text-xl font-semibold text-indigo-800">Unique Private Detail (Secret Key) *</h4>
          <p className="text-sm text-indigo-700">This crucial detail is **only seen by the Admin**. Do not include this in the public description!</p>
          <textarea
            name="privateSecret"
            value={form.privateSecret}
            onChange={handleChange}
            placeholder="Describe a detail only the true owner would know (e.g., specific damage, password, hidden initials, specific content)."
            required
            rows="3"
            className="mt-1 block w-full rounded-md border-indigo-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-2"
          ></textarea>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center px-4 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition duration-150"
        >
          {loading ? (
            <Loader2 className="w-5 h-5 mr-2 animate-spin" />
          ) : (
            <Briefcase className="w-5 h-5 mr-2" />
          )}
          {loading ? 'Submitting...' : 'Submit Found Item'}
        </button>
      </form>
    </div>
  );
};

// 4. Search and Claim Page
const SearchItemPage = ({ lostItems, db, userId }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [claimModal, setClaimModal] = useState(null); // stores the item being claimed
  const [claimMessage, setClaimMessage] = useState('');
  const [claimLoading, setClaimLoading] = useState(false);

  const filteredItems = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return lostItems.filter((item) => {
      const matchesSearch =
        item.itemName.toLowerCase().includes(term) ||
        item.publicDescription.toLowerCase().includes(term) ||
        item.locationFound.toLowerCase().includes(term);

      const matchesCategory = categoryFilter ? item.category === categoryFilter : true;
      const isAvailable = !item.isClaimed;

      return matchesSearch && matchesCategory && isAvailable;
    });
  }, [lostItems, searchTerm, categoryFilter]);

  const handleClaimInitiate = (item) => {
    setClaimModal({
      itemId: item.id,
      itemName: item.itemName,
      claimedBySecret: '',
    });
    setClaimMessage('');
  };

  const handleClaimSubmit = async (e) => {
    e.preventDefault();
    if (!db || !userId || !claimModal) return;

    setClaimLoading(true);

    const newClaim = {
      itemId: claimModal.itemId,
      itemName: claimModal.itemName,
      claimerId: userId,
      claimedBySecret: claimModal.claimedBySecret.trim(), // The user's secret key attempt
      timestamp: serverTimestamp(),
      status: 'Pending',
    };

    try {
      const claimsCollection = collection(db, CLAIMS_COLLECTION_PATH);
      await withRetry(() => addDoc(claimsCollection, newClaim));
      setClaimMessage('Claim submitted successfully! The Admin will review your Secret Key soon.');
      setClaimModal(null); // Close modal on success
    } catch (error) {
      console.error('Error submitting claim:', error);
      setClaimMessage(`Failed to submit claim: ${error.message}`);
    } finally {
      setClaimLoading(false);
    }
  };

  const ItemCard = ({ item }) => {
    // Generate a unique color based on the item's category for visual variety
    const colorMap = {
      'Electronics': 'bg-blue-500',
      'Clothing': 'bg-red-500',
      'Accessories': 'bg-yellow-500',
      'Keys & Locks': 'bg-orange-500',
      'Documents/ID': 'bg-green-500',
      'Books & Stationery': 'bg-purple-500',
      'Other': 'bg-gray-500',
    };
    const cardColor = colorMap[item.category] || 'bg-gray-500';

    return (
      <div className="bg-white rounded-xl shadow-lg overflow-hidden transition transform hover:scale-[1.01] duration-300 flex flex-col h-full">
        <div className={`p-8 text-white text-center ${cardColor}`}>
          <h3 className="text-4xl font-extrabold break-words">{item.itemName}</h3>
        </div>
        <div className="p-6 flex-grow flex flex-col justify-between">
          <div>
            <p className="text-base text-gray-700 mb-4">{item.publicDescription}</p>
            <div className="space-y-2 text-sm text-gray-500">
              <p className="flex items-center"><Tag className="w-4 h-4 mr-2 text-indigo-500" />{item.category}</p>
              <p className="flex items-center"><MapPin className="w-4 h-4 mr-2 text-indigo-500" />Found: {item.locationFound}</p>
              <p className="flex items-center"><Clock className="w-4 h-4 mr-2 text-indigo-500" />Reported: {item.timestamp}</p>
            </div>
          </div>
          <button
            onClick={() => handleClaimInitiate(item)}
            className="mt-4 w-full px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition duration-150"
          >
            Claim This Item
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto p-6 mt-8">
      <h2 className="text-3xl font-bold text-gray-900 flex items-center mb-6 border-b pb-3">
        <Search className="w-8 h-8 mr-3 text-indigo-600" /> Find Your Lost Item
      </h2>

      <div className="flex space-x-4 mb-8">
        <input
          type="text"
          placeholder="Search by name, description, or location..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="flex-grow rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-3"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-1/3 rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-3"
        >
          <option value="">All Categories</option>
          {ITEM_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {lostItems.length === 0 ? (
          <div className="md:col-span-3 text-center p-12 bg-gray-100 rounded-xl text-gray-600">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-orange-500" />
            <p className="text-lg font-semibold">No items have been reported yet. Be the first to report a found item!</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="md:col-span-3 text-center p-12 bg-gray-100 rounded-xl text-gray-600">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-orange-500" />
            <p className="text-lg font-semibold">No items matched your search criteria.</p>
          </div>
        ) : (
          filteredItems.map((item) => <ItemCard key={item.id} item={item} />)
        )}
      </div>

      {/* Claim Modal */}
      {claimModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md">
            <h3 className="text-2xl font-bold mb-4 text-indigo-700">Claim "{claimModal.itemName}"</h3>
            {claimMessage && (
              <p className="p-3 mb-4 text-sm bg-red-100 text-red-700 rounded">{claimMessage}</p>
            )}
            <p className="mb-4 text-gray-600">To successfully claim this item, please provide the **Unique Private Detail (Secret Key)** that only the true owner would know.</p>
            <form onSubmit={handleClaimSubmit}>
              <label className="block mb-4">
                <span className="text-gray-700 font-medium flex items-center">
                  <Key className="w-4 h-4 mr-1"/> Secret Key
                </span>
                <input
                  type="text"
                  required
                  value={claimModal.claimedBySecret}
                  onChange={(e) => setClaimModal({ ...claimModal, claimedBySecret: e.target.value })}
                  placeholder="Enter the unique secret detail..."
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 p-2"
                />
              </label>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setClaimModal(null)}
                  className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 transition duration-150"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={claimLoading}
                  className="px-4 py-2 flex items-center rounded-md text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition duration-150"
                >
                  {claimLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Submit Claim
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// 5. Admin Dashboard Page
const AdminDashboardPage = ({ lostItems, pendingClaims, db }) => {
  const [claimMessage, setClaimMessage] = useState('');
  const [claimMessageType, setClaimMessageType] = useState('');

  // Function to find the original item's private secret
  const getItemSecret = useCallback((itemId) => {
    const item = lostItems.find(i => i.id === itemId);
    return item ? item.privateSecret : 'Item Not Found';
  }, [lostItems]);

  const handleClaimAction = async (claim, action) => {
    if (!db) return;

    const originalSecret = getItemSecret(claim.itemId);
    const claimedSecret = claim.claimedBySecret;
    const isVerified = originalSecret && claimedSecret && originalSecret.trim().toLowerCase() === claimedSecret.trim().toLowerCase();

    // Determine new status based on action and verification
    let newStatus;
    if (action === 'approve') {
      newStatus = isVerified ? 'Approved - Verified' : 'Approved - Manual Override';
    } else if (action === 'reject') {
      newStatus = 'Rejected';
    } else {
      return;
    }

    try {
      // 1. Update the claim document
      const claimRef = doc(db, CLAIMS_COLLECTION_PATH, claim.id);
      await withRetry(() => updateDoc(claimRef, { status: newStatus, reviewDate: serverTimestamp(), isVerified }));

      // 2. If approved, mark the item as claimed
      if (action === 'approve') {
        const itemRef = doc(db, ITEMS_COLLECTION_PATH, claim.itemId);
        await withRetry(() => updateDoc(itemRef, { isClaimed: true, claimedBy: claim.claimerId }));
      }

      setClaimMessage(`Claim for "${claim.itemName}" was successfully ${action === 'approve' ? 'Approved' : 'Rejected'}.`);
      setClaimMessageType('success');
    } catch (error) {
      console.error(`Error processing claim (${action}):`, error);
      setClaimMessage(`Failed to process claim: ${error.message}`);
      setClaimMessageType('error');
    }
  };

  const ClaimCard = ({ claim }) => {
    const originalSecret = getItemSecret(claim.itemId);
    const isVerified = originalSecret && claim.claimedBySecret && originalSecret.trim().toLowerCase() === claim.claimedBySecret.trim().toLowerCase();
    const isPending = claim.status === 'Pending';

    const renderVerificationStatus = () => {
      if (isVerified) {
        return <span className="flex items-center text-sm font-semibold text-green-600"><CheckCircle className="w-4 h-4 mr-1" /> VERIFIED MATCH</span>;
      }
      return <span className="flex items-center text-sm font-semibold text-red-600"><XCircle className="w-4 h-4 mr-1" /> MISMATCH/UNVERIFIED</span>;
    };

    return (
      <div className="bg-white p-5 rounded-xl shadow-lg border border-gray-200">
        <h3 className="text-xl font-bold text-gray-800 mb-2">{claim.itemName}</h3>
        <p className="text-xs text-gray-500 mb-4 flex items-center"><Clock className="w-3 h-3 mr-1"/> Claimed on: {claim.timestamp}</p>

        <div className="grid grid-cols-2 gap-4 text-sm mb-4">
          <div className="p-3 bg-gray-50 rounded-lg">
            <p className="font-semibold text-gray-700 flex items-center mb-1"><Key className="w-4 h-4 mr-2 text-indigo-500" /> Original Secret Key (Admin View)</p>
            <p className="font-mono text-xs text-gray-800 break-words">{originalSecret}</p>
          </div>
          <div className="p-3 bg-indigo-50 rounded-lg">
            <p className="font-semibold text-indigo-700 flex items-center mb-1"><UserCheck className="w-4 h-4 mr-2 text-indigo-500" /> Claimer's Secret Attempt</p>
            <p className="font-mono text-xs text-indigo-800 break-words">{claim.claimedBySecret}</p>
          </div>
        </div>

        <div className="mb-4">{renderVerificationStatus()}</div>

        <div className="text-sm space-y-1 mb-4">
            <p className="flex items-center text-gray-600"><Users className="w-4 h-4 mr-2 text-gray-400" /> Claimer ID: <span className="font-mono ml-1 break-all">{claim.claimerId}</span></p>
            <p className="flex items-center text-gray-600"><MapPin className="w-4 h-4 mr-2 text-gray-400" /> Item ID: <span className="font-mono ml-1 break-all">{claim.itemId}</span></p>
            <p className="font-semibold">Status: <span className={`font-bold ${isPending ? 'text-orange-500' : (claim.status.includes('Approved') ? 'text-green-600' : 'text-red-600')}`}>{claim.status}</span></p>
        </div>


        {isPending && (
          <div className="flex space-x-3 mt-4">
            <button
              onClick={() => handleClaimAction(claim, 'approve')}
              className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium rounded-md text-white bg-green-600 hover:bg-green-700 transition duration-150"
            >
              <CheckCircle className="w-4 h-4 mr-2" /> Approve
            </button>
            <button
              onClick={() => handleClaimAction(claim, 'reject')}
              className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium rounded-md text-white bg-red-600 hover:bg-red-700 transition duration-150"
            >
              <XCircle className="w-4 h-4 mr-2" /> Reject
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto p-6 mt-8">
      <h2 className="text-3xl font-bold text-gray-900 flex items-center mb-6 border-b pb-3">
        <Shield className="w-8 h-8 mr-3 text-indigo-600" /> Admin Dashboard
      </h2>

      {claimMessage && (
        <div className={`p-3 rounded-lg flex items-center mb-6 shadow-md ${claimMessageType === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {claimMessageType === 'success' ? <CheckCircle className="w-5 h-5 mr-2" /> : <AlertTriangle className="w-5 h-5 mr-2" />}
          {claimMessage}
        </div>
      )}

      <h3 className="text-2xl font-semibold text-gray-800 mb-4">Pending Claims ({pendingClaims.length})</h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {pendingClaims.length === 0 ? (
          <div className="md:col-span-2 text-center p-12 bg-gray-100 rounded-xl text-gray-600">
            <UserCheck className="w-10 h-10 mx-auto mb-3 text-green-500" />
            <p className="text-lg font-semibold">No pending claims. All clear!</p>
          </div>
        ) : (
          pendingClaims.map((claim) => <ClaimCard key={claim.id} claim={claim} />)
        )}
      </div>
    </div>
  );
};


// --- MAIN APP COMPONENT ---
const App = () => {
  const { db, userId, isAuthReady, isAdmin, systemError } = useFirebase();
  const { lostItems, pendingClaims } = useLostAndFoundData(db, isAuthReady, userId);
  const [page, setPage] = useState('search'); // 'search', 'report', 'admin'

  // Show Loading State
  if (!isAuthReady && !systemError) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mr-3" />
        <p className="text-xl text-gray-700">Loading System...</p>
      </div>
    );
  }

  const renderPage = () => {
    if (page === 'search') {
      return <SearchItemPage lostItems={lostItems} db={db} userId={userId} />;
    }
    if (page === 'report') {
      return <ReportItemPage db={db} userId={userId} />;
    }
    if (page === 'admin' && isAdmin) {
      return <AdminDashboardPage lostItems={lostItems} pendingClaims={pendingClaims} db={db} />;
    }
    // Fallback if admin page is accessed by non-admin or page is unknown
    return (
      <div className="max-w-3xl mx-auto p-6 mt-8 text-center">
        <AlertTriangle className="w-12 h-12 mx-auto text-red-500 mb-4" />
        <h2 className="text-2xl font-bold text-red-700">Access Denied</h2>
        <p className="text-gray-600">You do not have permission to view this page or the page does not exist.</p>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      <Navbar currentPage={page} setPage={setPage} isAdmin={isAdmin} />
      <div className="container mx-auto px-4 pb-16">
        {systemError && (
          <div className="p-4 bg-red-100 border border-red-400 text-red-700 rounded-lg mt-4 flex items-center">
            <AlertTriangle className="w-5 h-5 mr-3 flex-shrink-0" />
            <span className="font-semibold">Initialization Error:</span> {systemError}
          </div>
        )}
        {renderPage()}
      </div>
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-lg p-2">
         <SystemStatus userId={userId} isAdmin={isAdmin} error={systemError} />
      </div>
    </div>
  );
};

export default App;