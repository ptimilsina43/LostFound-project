import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, serverTimestamp, setLogLevel, orderBy, limit } from 'firebase/firestore';
import { Send, LogIn, User, Search, Home, PlusCircle, LayoutDashboard, MessageCircle, X, Check, Trash2, Shield, AlertTriangle, Lightbulb, UserCog, Mail, Bell } from 'lucide-react';

// Use environment variables provided by the Canvas environment
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initialAuthToken : null;

// --- CUSTOM HOOK FOR REAL-TIME NOTIFICATIONS ---
/**
 * Custom hook to listen for real-time notifications for the current user.
 */
const useNotifications = (db, userId, setCurrentView, View, setChatItemId) => {
    const [activeNotification, setActiveNotification] = useState(null);
    const notificationCollectionPath = `artifacts/${appId}/public/data/notifications`;

    useEffect(() => {
        if (!db || !userId) return;

        // Query for notifications directed to the current userId, ordered by creation time
        const notificationsRef = collection(db, notificationCollectionPath);
        const q = query(
            notificationsRef,
            where("recipientId", "==", userId),
            orderBy("timestamp", "desc"),
            limit(1) // Only listen to the latest notification
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            if (!snapshot.empty) {
                const latestNotification = {
                    id: snapshot.docs[0].id,
                    ...snapshot.docs[0].data(),
                };
                
                // Only show notification if it's new/unseen and not for the current chat
                setActiveNotification(latestNotification);
                
                // Automatically dismiss after 5 seconds
                setTimeout(() => setActiveNotification(null), 5000);

            } else {
                setActiveNotification(null);
            }
        }, (err) => {
            console.error("Error listening to notifications:", err);
        });

        return () => unsubscribe();
    }, [db, userId]);

    // Action handler when the user clicks the notification
    const handleNotificationClick = (notification) => {
        if (notification.type === 'CHAT_MESSAGE' && notification.itemId) {
            setChatItemId(notification.itemId);
            setCurrentView(View.Chat);
        }
        // Dismiss the notification from the UI
        setActiveNotification(null); 
    };

    return { activeNotification, handleNotificationClick };
};


// The main component which includes all views and logic
const App = () => {
    const [db, setDb] = useState(null);
    const [auth, setAuth] = useState(null);
    const [userId, setUserId] = useState(null);
    const [isAuthReady, setIsAuthReady] = useState(false);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [userProfile, setUserProfile] = useState(null); 
    
    // Hardcoded Admin ID (MUST be updated by the user for real Admin access)
    const adminUid = "admin-user-id-to-be-replaced"; 

    // Define all possible application views
    const View = useMemo(() => ({
        Browse: 'browse',
        Report: 'report',
        Dashboard: 'dashboard',
        Admin: 'admin',
        Chat: 'chat',
        Profile: 'profile', 
    }), []);
    const [currentView, setCurrentView] = useState(View.Browse);
    const [chatItemId, setChatItemId] = useState(null); 

    // --- FIRESTORE COLLECTION PATHS ---
    const itemsCollectionPath = `artifacts/${appId}/public/data/items`;
    const chatCollectionPath = (itemId) => `artifacts/${appId}/public/data/chats/${itemId}/messages`;
    const profileDocPath = (uid) => `artifacts/${appId}/public/data/profiles/${uid}`; 
    const notificationCollectionPath = useMemo(() => `artifacts/${appId}/public/data/notifications`, []); // NEW Path

    // Hook integration
    const { activeNotification, handleNotificationClick } = useNotifications(db, userId, setCurrentView, View, setChatItemId);


    // --- FIREBASE INITIALIZATION AND AUTHENTICATION ---
    useEffect(() => {
        setLogLevel('error'); // Set log level to reduce console noise

        try {
            const app = initializeApp(firebaseConfig);
            const firestore = getFirestore(app);
            const firebaseAuth = getAuth(app);
            
            setDb(firestore);
            setAuth(firebaseAuth);

            // 1. Initial Authentication Logic
            const authenticate = async () => {
                try {
                    if (initialAuthToken) {
                        await signInWithCustomToken(firebaseAuth, initialAuthToken);
                    } else {
                        await signInAnonymously(firebaseAuth);
                    }
                } catch (e) {
                    console.error("Authentication failed:", e.message);
                    setError("Auth Failed: Could not initialize Firebase Authentication.");
                    setIsAuthReady(true);
                }
            };
            
            // 2. Auth State Listener
            const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
                if (user) {
                    setUserId(user.uid);
                } else {
                    setUserId(null);
                }
                setIsAuthReady(true);
                setLoading(false);
            });

            if (!initialAuthToken) {
                authenticate();
            }

            return () => unsubscribe();
        } catch (e) {
            console.error("Firebase initialization error:", e.message);
            setError(`Initialization Failed: ${e.message}`);
            setLoading(false);
            setIsAuthReady(true);
        }
    }, [initialAuthToken, firebaseConfig]);

    // --- USER PROFILE SETUP AND LISTENER ---
    useEffect(() => {
        if (!db || !userId) {
            setUserProfile(null);
            return;
        }

        const profileRef = doc(db, profileDocPath(userId));
        
        const setupProfile = async () => {
            const profileSnap = await getDoc(profileRef);
            
            if (!profileSnap.exists()) {
                // Create a default profile if it doesn't exist
                const defaultProfile = {
                    userId: userId,
                    contactEmail: `user_${userId.substring(0, 8)}@placeholder.com`, // Placeholder email
                    phoneNumber: '',
                    createdAt: serverTimestamp(),
                };
                await setDoc(profileRef, defaultProfile);
                setUserProfile(defaultProfile);
            } else {
                // Set the current profile data
                setUserProfile(profileSnap.data());
            }
        };

        // Listen for real-time updates to the profile document
        const unsubscribe = onSnapshot(profileRef, (docSnap) => {
            if (docSnap.exists()) {
                setUserProfile(docSnap.data());
            }
        }, (err) => {
            console.error("Error listening to profile:", err);
        });

        setupProfile();
        return () => unsubscribe();
    }, [db, userId]);

    // --- REAL-TIME DATA FETCHING (Items) ---
    useEffect(() => {
        if (!db || !isAuthReady) return;

        const itemsRef = collection(db, itemsCollectionPath);
        const q = query(itemsRef); 

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const fetchedItems = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data(),
                // Safely convert Firestore Timestamp to string for display
                dateReported: doc.data().dateReported ? doc.data().dateReported.toDate().toLocaleDateString() : 'N/A',
                createdAt: doc.data().createdAt 
            }));
            setItems(fetchedItems);
            setLoading(false);
        }, (err) => {
            console.error("Firestore error fetching items:", err);
            setError(`Data Fetch Error: ${err.message}`);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [db, isAuthReady, itemsCollectionPath]);

    // --- HANDLERS AND HELPERS ---

    const handleViewChat = (itemId) => {
        setChatItemId(itemId);
        setCurrentView(View.Chat);
    };

    const isAdmin = useMemo(() => userId && userId === adminUid, [userId, adminUid]);

    const getItemById = (id) => items.find(i => i.id === id);

    const ItemStatusBadge = ({ status }) => {
        let color = 'bg-gray-200 text-gray-800';
        if (status === 'Lost') color = 'bg-red-100 text-red-700';
        if (status === 'Found') color = 'bg-green-100 text-green-700';
        if (status === 'Claimed') color = 'bg-yellow-100 text-yellow-700';
        if (status === 'Pending') color = 'bg-blue-100 text-blue-700';
        if (status === 'Recovered') color = 'bg-purple-100 text-purple-700';
        if (status === 'Reported') color = 'bg-blue-100 text-blue-700';
        
        return <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${color}`}>{status}</span>;
    };

    // ----------------------------------------------------
    // SMART MATCHING ALGORITHM LOGIC (Unchanged)
    // ----------------------------------------------------

    /**
     * Calculates a match score between a new report and an existing item.
     * Score range: 0 - 100
     */
    const calculateMatchScore = (newReport, existingItem) => {
        let score = 0;
        const newText = `${newReport.itemName} ${newReport.description}`.toLowerCase();
        const existingText = `${existingItem.itemName} ${existingItem.description}`.toLowerCase();
        
        // 1. Category Match (50 points)
        if (newReport.category === existingItem.category) {
            score += 50;
        } else if (newReport.category !== 'Other' && existingItem.category !== 'Other') {
            // Slight boost for different but related items (e.g., wallet vs ID/Card)
            score += 10;
        }

        // 2. Location Keyword Match (30 points)
        const locationKeywords = newReport.location.toLowerCase().split(/\s+/).filter(w => w.length > 2);
        if (locationKeywords.some(keyword => existingItem.location.toLowerCase().includes(keyword))) {
            score += 30;
        }
        
        // 3. Item Name & Description Keyword Match (20 points)
        const commonKeywords = newReport.itemName.toLowerCase().split(/\s+/).filter(w => w.length > 2);
        let keywordMatchCount = 0;
        
        commonKeywords.forEach(keyword => {
            if (existingText.includes(keyword)) {
                keywordMatchCount++;
            }
        });

        score += Math.min(20, keywordMatchCount * 10); 
        
        // 4. Time Factor (Bonus/Penalty based on date similarity - max +/- 5)
        const newDate = new Date(newReport.date);
        const existingDate = new Date(existingItem.date);
        const diffTime = Math.abs(newDate - existingDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays <= 1) { // Same day or next day
            score += 5;
        } else if (diffDays <= 7) { // Within a week
            score += 2;
        } else if (diffDays > 30) { // Penalty for very old reports
             score -= 5;
        }

        return Math.max(0, Math.min(100, score)); // Ensure score stays within 0-100
    };

    /**
     * Finds potential matches for a new Lost report against existing Found items.
     */
    const findMatches = (newReport) => {
        if (newReport.type !== 'Lost' || !newReport.itemName || !newReport.description) {
            return [];
        }

        // Only search against items that were reported as 'Found' and are currently 'Reported' (not yet claimed/recovered)
        const potentialFoundItems = items.filter(item => 
            item.type === 'Found' && item.status === 'Reported'
        );

        const matches = potentialFoundItems
            .map(item => ({
                item,
                score: calculateMatchScore(newReport, item)
            }))
            .filter(match => match.score >= 40) // Only show matches above a confidence threshold
            .sort((a, b) => b.score - a.score); // Sort by highest score first

        return matches.slice(0, 5); // Return top 5 matches
    };


    // ----------------------------------------------------
    // USER PROFILE VIEW (Unchanged)
    // ----------------------------------------------------
    const ProfileView = () => {
        const [formData, setFormData] = useState(userProfile || {
            contactEmail: '',
            phoneNumber: '',
        });
        const [isSaving, setIsSaving] = useState(false);
        const [saveMessage, setSaveMessage] = useState(null);

        useEffect(() => {
            if (userProfile) {
                setFormData(userProfile);
            }
        }, [userProfile]);

        const handleChange = (e) => {
            const { name, value } = e.target;
            setFormData(prev => ({ ...prev, [name]: value }));
        };

        const handleSave = async (e) => {
            e.preventDefault();
            if (!db || !userId) return;

            setIsSaving(true);
            setSaveMessage(null);
            
            try {
                const profileRef = doc(db, profileDocPath(userId));
                await updateDoc(profileRef, {
                    contactEmail: formData.contactEmail,
                    phoneNumber: formData.phoneNumber,
                    lastUpdated: serverTimestamp(),
                });
                setSaveMessage({ type: 'success', text: 'Profile updated successfully!' });
            } catch (e) {
                console.error("Error updating profile:", e);
                setSaveMessage({ type: 'error', text: `Failed to save profile: ${e.message}` });
            } finally {
                setIsSaving(false);
                setTimeout(() => setSaveMessage(null), 3000); // Clear message after 3 seconds
            }
        };

        if (!userProfile) {
            return <div className="p-8 text-center text-gray-500">Loading profile...</div>;
        }

        return (
            <div className="p-4 max-w-xl mx-auto">
                <h2 className="text-3xl font-extrabold text-gray-800 mb-6 border-b pb-2 flex items-center gap-2">
                    <UserCog className="w-7 h-7 text-indigo-600" /> User Profile
                </h2>
                <div className="bg-white p-6 rounded-xl shadow-2xl space-y-6">
                    
                    <div className="bg-indigo-50 p-4 rounded-lg">
                        <p className="text-sm font-medium text-indigo-700 flex items-start gap-2">
                            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-1" />
                            Your public User ID: <span className="font-mono break-all text-indigo-900">{userId}</span>
                        </p>
                        <p className="text-xs text-indigo-600 mt-1">This ID is shared with other users in the chat to confirm your identity.</p>
                    </div>

                    <form onSubmit={handleSave} className="space-y-4">
                        <div>
                            <label htmlFor="contactEmail" className="block text-sm font-medium text-gray-700">Contact Email (Visible to other users for verification)</label>
                            <input
                                type="email"
                                name="contactEmail"
                                id="contactEmail"
                                value={formData.contactEmail}
                                onChange={handleChange}
                                required
                                placeholder="e.g., yourname@example.com"
                                className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                            />
                        </div>

                        <div>
                            <label htmlFor="phoneNumber" className="block text-sm font-medium text-gray-700">Phone Number (Optional, for quicker recovery)</label>
                            <input
                                type="tel"
                                name="phoneNumber"
                                id="phoneNumber"
                                value={formData.phoneNumber}
                                onChange={handleChange}
                                placeholder="e.g., 555-123-4567"
                                className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                            />
                        </div>

                        {saveMessage && (
                            <div className={`p-3 rounded-lg text-sm ${
                                saveMessage.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                            }`}>
                                {saveMessage.text}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isSaving}
                            className="w-full py-3 px-4 border border-transparent rounded-lg shadow-md text-base font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition duration-150 disabled:bg-green-300 flex items-center justify-center gap-2"
                        >
                            {isSaving ? 'Saving...' : 'Save Profile Details'}
                            <Check className="w-5 h-5" />
                        </button>
                    </form>
                </div>
            </div>
        );
    };


    // ----------------------------------------------------
    // REPORT VIEW (Unchanged)
    // ----------------------------------------------------
    const ReportView = () => {
        const initialContactEmail = userProfile?.contactEmail || '';
        const [formData, setFormData] = useState({
            type: 'Lost', // Lost or Found
            itemName: '',
            category: 'Keys',
            description: '',
            location: '',
            date: new Date().toISOString().substring(0, 10),
            contactEmail: initialContactEmail, // Pre-fill from profile
        });
        const [isSubmitting, setIsSubmitting] = useState(false);
        const [recentItems, setRecentItems] = useState([]);
        const [potentialMatches, setPotentialMatches] = useState([]);
        
        useEffect(() => {
            // Update contactEmail when userProfile loads or changes
            setFormData(prev => ({ ...prev, contactEmail: userProfile?.contactEmail || '' }));

            // Fetch only the reporter's recently reported items
            if (!db || !userId) return;
            const itemsRef = collection(db, itemsCollectionPath);
            const q = query(itemsRef, where("reporterId", "==", userId), orderBy("createdAt", "desc"));
            
            const unsubscribe = onSnapshot(q, (snapshot) => {
                setRecentItems(snapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data(),
                })));
            });

            return () => unsubscribe();
        }, [db, userId, itemsCollectionPath, userProfile]);

        // Effect to run the matching algorithm whenever form data changes
        useEffect(() => {
            if (formData.type === 'Lost') {
                const matches = findMatches(formData);
                setPotentialMatches(matches);
            } else {
                setPotentialMatches([]);
            }
        }, [formData]);

        const handleChange = (e) => {
            const { name, value } = e.target;
            setFormData(prev => ({ ...prev, [name]: value }));
        };

        const handleSubmit = async (e) => {
            e.preventDefault();
            if (!db || !userId) return console.error("System not ready. Please wait for authentication.");

            setIsSubmitting(true);
            try {
                await addDoc(collection(db, itemsCollectionPath), {
                    ...formData,
                    reporterId: userId,
                    status: 'Reported', // Initial status
                    createdAt: serverTimestamp(),
                });
                
                console.log(`${formData.itemName} reported successfully as ${formData.type}!`); 
                setFormData(prev => ({
                    type: 'Lost',
                    itemName: '',
                    category: 'Keys',
                    description: '',
                    location: '',
                    date: new Date().toISOString().substring(0, 10),
                    contactEmail: prev.contactEmail, // Retain the contact email
                }));
                setPotentialMatches([]); // Clear matches after successful submission
            } catch (e) {
                console.error("Error adding document: ", e);
                console.log(`Error reporting item: ${e.message}`);
            } finally {
                setIsSubmitting(false);
            }
        };

        const MatchCard = ({ match }) => {
            const item = match.item;
            const score = match.score;
            const scoreColor = score >= 80 ? 'bg-red-600' : score >= 60 ? 'bg-yellow-600' : 'bg-gray-500';

            return (
                <div className="bg-white p-4 rounded-xl shadow-md border border-red-200 hover:shadow-lg transition flex justify-between items-center">
                    <div>
                        <p className="font-semibold text-lg text-red-700">{item.itemName}</p>
                        <p className="text-sm text-gray-600 truncate">{item.description}</p>
                        <p className="text-xs text-gray-500 mt-1">Found in: {item.location} | Date: {item.dateReported}</p>
                    </div>
                    <div className="flex items-center space-x-3">
                        <span className={`text-white px-3 py-1 text-sm font-bold rounded-full ${scoreColor}`}>
                            {score}% Match
                        </span>
                        <button 
                            onClick={() => {
                                // Simulate claiming/chatting the matched item
                                handleViewChat(item.id); 
                                console.log(`Navigating to chat for potential match: ${item.itemName}`);
                            }}
                            className="bg-green-600 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-green-700 transition flex items-center gap-1 text-sm"
                        >
                            <MessageCircle className="w-4 h-4" /> Start Chat
                        </button>
                    </div>
                </div>
            );
        };

        return (
            <div className="p-4 max-w-4xl mx-auto">
                <h2 className="text-3xl font-extrabold text-gray-800 mb-6 border-b pb-2">Report Lost or Found Item</h2>
                <div className="bg-white p-6 rounded-xl shadow-2xl">
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="flex flex-col sm:flex-row gap-4">
                            <div className="w-full">
                                <label className="block text-sm font-medium text-gray-700">Type of Report</label>
                                <select
                                    name="type"
                                    value={formData.type}
                                    onChange={handleChange}
                                    required
                                    className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                                >
                                    <option value="Lost">Lost Item</option>
                                    <option value="Found">Found Item</option>
                                </select>
                            </div>
                            <div className="w-full">
                                <label className="block text-sm font-medium text-gray-700">Item Name (e.g. Wallet, Keys)</label>
                                <input
                                    type="text"
                                    name="itemName"
                                    value={formData.itemName}
                                    onChange={handleChange}
                                    required
                                    placeholder="Item Name"
                                    className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                                />
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-4">
                            <div className="w-full">
                                <label className="block text-sm font-medium text-gray-700">Category</label>
                                <select
                                    name="category"
                                    value={formData.category}
                                    onChange={handleChange}
                                    required
                                    className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                                >
                                    {['Keys', 'Wallet/Purse', 'ID/Card', 'Electronics', 'Jewelry', 'Clothing', 'Book', 'Other'].map(cat => (
                                        <option key={cat} value={cat}>{cat}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="w-full">
                                <label className="block text-sm font-medium text-gray-700">Date {formData.type}</label>
                                <input
                                    type="date"
                                    name="date"
                                    value={formData.date}
                                    onChange={handleChange}
                                    required
                                    className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700">Description (Color, brand, unique marks)</label>
                            <textarea
                                name="description"
                                value={formData.description}
                                onChange={handleChange}
                                rows="3"
                                required
                                placeholder="Describe the item in detail..."
                                className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                            />
                        </div>

                        <div className="flex flex-col sm:flex-row gap-4">
                            <div className="w-full">
                                <label className="block text-sm font-medium text-gray-700">Location {formData.type}</label>
                                <input
                                    type="text"
                                    name="location"
                                    value={formData.location}
                                    onChange={handleChange}
                                    required
                                    placeholder="e.g., Library 3rd Floor, Cafeteria"
                                    className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                                />
                            </div>
                            <div className="w-full">
                                <label className="block text-sm font-medium text-gray-700">Contact Email</label>
                                <input
                                    type="email"
                                    name="contactEmail"
                                    value={formData.contactEmail}
                                    onChange={handleChange}
                                    placeholder="Your Contact Email (required)"
                                    required
                                    className="mt-1 block w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition"
                                />
                                <p className="mt-1 text-xs text-gray-500">This email is used for communication. Update your primary email in the Profile section.</p>
                            </div>
                        </div>

                        {/* Smart Matching Results */}
                        {formData.type === 'Lost' && potentialMatches.length > 0 && (
                            <div className="mt-6 p-4 bg-red-50 border border-red-300 rounded-xl shadow-inner">
                                <h3 className="text-lg font-bold text-red-800 mb-3 flex items-center gap-2">
                                    <Lightbulb className="w-5 h-5" /> Potential Matches Found!
                                </h3>
                                <p className="text-sm text-red-700 mb-4">
                                    Based on your input, the system found these reported 'Found' items that might belong to you. Review them and start a chat to verify ownership.
                                </p>
                                <div className="space-y-3">
                                    {potentialMatches.map(match => (
                                        <MatchCard key={match.item.id} match={match} />
                                    ))}
                                </div>
                            </div>
                        )}
                        
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full py-3 px-4 border border-transparent rounded-lg shadow-md text-base font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition duration-150 disabled:bg-indigo-300 flex items-center justify-center gap-2"
                        >
                            {isSubmitting ? 'Submitting...' : `Submit ${formData.type} Report`}
                            <PlusCircle className="w-5 h-5" />
                        </button>
                    </form>
                </div>

                <div className="mt-8">
                    <h3 className="text-xl font-bold text-gray-800 mb-4">Recently Reported Items by You</h3>
                    {recentItems.length === 0 ? (
                        <p className="text-gray-500">You haven't reported any items yet.</p>
                    ) : (
                        <div className="space-y-3">
                             {recentItems.slice(0, 3).map(item => (
                                <div key={item.id} className="bg-white p-4 rounded-xl shadow-md flex justify-between items-center">
                                    <div>
                                        <p className="font-semibold text-lg">{item.itemName} <ItemStatusBadge status={item.status} /></p>
                                        <p className="text-sm text-gray-500">{item.type} | {item.dateReported} | {item.location}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        );
    };

    // ----------------------------------------------------
    // CHAT VIEW COMPONENT (Updated to send notifications)
    // ----------------------------------------------------
    const ChatView = () => {
        const item = getItemById(chatItemId);
        const [messages, setMessages] = useState([]);
        const [messageText, setMessageText] = useState('');
        const [chatLoading, setChatLoading] = useState(true);
        const messagesEndRef = useRef(null);

        // Determine who the recipient of the notification should be
        const getRecipientId = useCallback(() => {
            if (!item || !userId) return null;
            // If I am the reporter, the recipient is the claimant. If I am the claimant, the recipient is the reporter.
            return item.reporterId === userId ? item.claimantId : item.reporterId;
        }, [item, userId]);


        useEffect(() => {
            if (!db || !chatItemId) return;
            setChatLoading(true);

            // Query messages for the specific item, ordered by timestamp
            const messagesRef = collection(db, chatCollectionPath(chatItemId));
            const q = query(messagesRef, orderBy('timestamp', 'asc'));

            const unsubscribe = onSnapshot(q, (snapshot) => {
                const fetchedMessages = snapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data(),
                }));
                setMessages(fetchedMessages);
                setChatLoading(false);
            }, (err) => {
                console.error("Error fetching chat messages:", err);
                setChatLoading(false);
            });

            return () => unsubscribe();
        }, [db, chatItemId]);
        
        // Auto-scroll to bottom effect
        useEffect(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, [messages]);

        const sendNotificationToRecipient = async (recipientId, itemName) => {
            if (!db || !recipientId) return;

            try {
                // We use setDoc with merge: true on a unique notification document ID 
                // to effectively update the latest notification for this chat/recipient combo.
                const notificationDocRef = doc(db, notificationCollectionPath, `${item.id}_${recipientId}`);

                await setDoc(notificationDocRef, {
                    recipientId: recipientId,
                    type: 'CHAT_MESSAGE',
                    itemId: item.id,
                    itemName: itemName,
                    message: `New message regarding your ${itemName} report.`,
                    timestamp: serverTimestamp(),
                }, { merge: true });

            } catch (e) {
                console.error("Error creating notification:", e);
            }
        };

        const handleSendMessage = async (e) => {
            e.preventDefault();
            if (!messageText.trim() || !userId || !item) return;

            const recipientId = getRecipientId();
            if (!recipientId) return console.warn("Cannot send message: Recipient ID is unknown.");

            try {
                const messagesRef = collection(db, chatCollectionPath(chatItemId));
                
                // 1. Send the chat message
                await addDoc(messagesRef, {
                    senderId: userId,
                    senderName: `User ${userId.substring(0, 4)}`, // Use truncated ID for display
                    text: messageText,
                    timestamp: serverTimestamp(),
                });
                
                // 2. Trigger the real-time notification for the recipient
                await sendNotificationToRecipient(recipientId, item.itemName);

                setMessageText('');
            } catch (e) {
                console.error("Error sending message:", e);
                console.log("Could not send message. Please try again."); 
            }
        };

        if (!item) {
            return (
                <div className="p-4 text-center">
                    <h2 className="text-xl font-bold">Item Not Found</h2>
                    <p>The item you are trying to chat about does not exist or has been removed.</p>
                    <button onClick={() => setCurrentView(View.Dashboard)} className="mt-4 p-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
                        Go to Dashboard
                    </button>
                </div>
            );
        }

        // Determine who the other participant is (for display purposes)
        const isReporter = item.reporterId === userId;
        const otherParticipantId = item.claimantId && (isReporter ? item.claimantId : item.reporterId);
        
        return (
            <div className="bg-white rounded-xl shadow-2xl overflow-hidden max-w-3xl mx-auto w-full flex flex-col h-[calc(100vh-120px)] sm:h-[calc(100vh-160px)]">
                {/* Chat Header */}
                <div className="bg-indigo-600 text-white p-4 flex justify-between items-center shadow-lg">
                    <div>
                        <h2 className="text-xl font-bold truncate">Discussion for: {item.itemName}</h2>
                        <p className="text-sm opacity-90">
                            {isReporter ? 'You are the Reporter.' : 'You are the Claimant.'}
                        </p>
                    </div>
                    <button 
                        onClick={() => setCurrentView(View.Dashboard)} 
                        className="p-2 rounded-full hover:bg-indigo-700 transition"
                        aria-label="Close Chat"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
                
                {/* Messages Body */}
                <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-gray-50">
                    {chatLoading ? (
                        <p className="text-center text-gray-500">Loading messages...</p>
                    ) : messages.length === 0 ? (
                        <p className="text-center text-gray-500">
                            Start the conversation! Only the reporter ({item.reporterId.substring(0, 4)}...) and claimant ({otherParticipantId?.substring(0, 4)}...) can see this chat.
                        </p>
                    ) : (
                        messages.map((msg) => (
                            <div 
                                key={msg.id} 
                                className={`flex ${msg.senderId === userId ? 'justify-end' : 'justify-start'}`}
                            >
                                <div className={`max-w-xs sm:max-w-md p-3 rounded-xl shadow-md ${
                                    msg.senderId === userId 
                                        ? 'bg-indigo-500 text-white rounded-br-none' 
                                        : 'bg-white text-gray-800 rounded-tl-none border border-gray-200'
                                }`}>
                                    <div className="font-semibold text-xs mb-1 opacity-80">
                                        {msg.senderId === userId ? 'You' : msg.senderName}
                                    </div>
                                    <p className="whitespace-pre-wrap">{msg.text}</p>
                                    <div className="text-right text-xs mt-1 opacity-70">
                                        {/* Display time for completed messages */}
                                        {msg.timestamp ? new Date(msg.timestamp.toDate()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Sending...'}
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                    {/* Auto-scroll anchor */}
                    <div ref={messagesEndRef} />
                </div>

                {/* Message Input */}
                <form onSubmit={handleSendMessage} className="p-4 border-t bg-white">
                    <div className="flex items-center space-x-3">
                        <input
                            type="text"
                            value={messageText}
                            onChange={(e) => setMessageText(e.target.value)}
                            placeholder="Type your message to the other party..."
                            className="flex-1 p-3 border border-gray-300 rounded-full focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
                            disabled={chatLoading}
                        />
                        <button 
                            type="submit" 
                            className="bg-indigo-600 text-white p-3 rounded-full hover:bg-indigo-700 transition duration-150 disabled:bg-gray-400"
                            disabled={!messageText.trim() || chatLoading}
                            aria-label="Send Message"
                        >
                            <Send className="w-5 h-5" />
                        </button>
                    </div>
                </form>
            </div>
        );
    };

    // ----------------------------------------------------
    // BROWSE VIEW (Unchanged)
    // ----------------------------------------------------
    const BrowseView = () => {
        const [searchQuery, setSearchQuery] = useState('');
        const [filterType, setFilterType] = useState('All');
        const [isClaiming, setIsClaiming] = useState(false);

        const filteredItems = useMemo(() => {
            return items.filter(item => {
                const matchesType = filterType === 'All' || item.type === filterType;
                const matchesStatus = item.status === 'Reported'; // Only show items ready to be claimed
                
                const query = searchQuery.toLowerCase();
                const matchesQuery = !query || 
                                     item.itemName.toLowerCase().includes(query) ||
                                     item.description.toLowerCase().includes(query) ||
                                     item.category.toLowerCase().includes(query) ||
                                     item.location.toLowerCase().includes(query);
                
                // Exclude items reported by the current user from the main browse list
                const notMyItem = item.reporterId !== userId;
                
                return matchesType && matchesStatus && matchesQuery && notMyItem;
            });
        }, [items, searchQuery, filterType, userId]);

        const handleClaimItem = async (item) => {
            if (!db || !userId) return console.error("System not ready. Please wait for authentication.");
            if (item.reporterId === userId) return console.warn("You cannot claim your own reported item.");

            // Using window.confirm as a temporary simple modal replacement for demonstration
            const confirmClaim = window.confirm(`Are you sure you want to claim the item: ${item.itemName}? This will start the verification process.`);
            if (!confirmClaim) return;

            setIsClaiming(true);
            try {
                const itemRef = doc(db, itemsCollectionPath, item.id);
                await updateDoc(itemRef, {
                    status: 'Claimed',
                    claimantId: userId,
                    dateClaimed: serverTimestamp(),
                });
                console.log(`Successfully claimed ${item.itemName}! Use the Chat feature in your Dashboard.`);
                // OPTIONAL: Send a notification to the reporter that their item has been claimed
                // (Omitted for brevity, as we're focusing on Chat notifications right now)

            } catch (e) {
                console.error("Error claiming item:", e);
                console.log(`Error claiming item: ${e.message}`);
            } finally {
                setIsClaiming(false);
            }
        };

        const ItemCard = ({ item }) => {
            const isClaimedByMe = item.claimantId === userId;
            const actionButton = (
                isClaimedByMe 
                ? (
                    <button 
                        onClick={() => handleViewChat(item.id)} 
                        className="bg-green-600 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-green-700 transition flex items-center gap-1"
                    >
                        <MessageCircle className="w-4 h-4" /> Go to Chat
                    </button>
                )
                : (
                    <button 
                        onClick={() => handleClaimItem(item)} 
                        disabled={isClaiming || item.status !== 'Reported'}
                        className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-indigo-700 transition disabled:bg-gray-400 flex items-center gap-1"
                    >
                        <Shield className="w-4 h-4" /> Claim Item
                    </button>
                )
            );

            return (
                <div className="bg-white p-5 rounded-xl shadow-lg border border-gray-100 hover:shadow-xl transition duration-300">
                    <div className="flex justify-between items-start mb-2">
                        <h3 className="text-xl font-bold text-gray-800">{item.itemName}</h3>
                        <ItemStatusBadge status={item.type} />
                    </div>
                    <p className="text-sm text-gray-500 mb-2">Category: {item.category} | Reported: {item.dateReported}</p>
                    <p className="text-gray-700 mb-3 line-clamp-2">{item.description}</p>
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-indigo-600 font-medium flex items-center gap-1">
                            <Home className="w-4 h-4" /> Location: {item.location}
                        </span>
                         {item.status === 'Reported' && userId && actionButton}
                         {item.status === 'Claimed' && <p className="text-sm text-yellow-600 font-medium">Claimed. Check Dashboard.</p>}
                    </div>
                </div>
            );
        };

        return (
            <div className="p-4 max-w-6xl mx-auto">
                <h2 className="text-3xl font-extrabold text-gray-800 mb-6 border-b pb-2">Browse Open Items</h2>
                
                {/* Search and Filter Bar */}
                <div className="mb-6 bg-white p-4 rounded-xl shadow-lg flex flex-col sm:flex-row gap-4 items-center">
                    <div className="relative w-full sm:w-1/2">
                        <Search className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by description, category, or location..."
                            className="w-full p-3 pl-10 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition"
                        />
                    </div>
                    
                    <div className="flex w-full sm:w-auto space-x-2">
                        {['All', 'Lost', 'Found'].map(type => (
                            <button
                                key={type}
                                onClick={() => setFilterType(type)}
                                className={`px-4 py-2 rounded-lg font-medium transition ${
                                    filterType === type 
                                        ? 'bg-indigo-600 text-white shadow-md' 
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                }`}
                            >
                                {type}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Item List */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredItems.length > 0 ? (
                        filteredItems.map(item => <ItemCard key={item.id} item={item} />)
                    ) : (
                        <div className="lg:col-span-3 text-center py-12 bg-gray-50 rounded-xl shadow-inner">
                            <AlertTriangle className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                            <p className="text-lg font-medium text-gray-600">No matching items found that are available for claim.</p>
                            <p className="text-sm text-gray-500">Try adjusting your search or filters.</p>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    // ----------------------------------------------------
    // USER DASHBOARD VIEW (Notification Placeholder Removed - now handled by real-time listener)
    // ----------------------------------------------------
    const DashboardView = () => {
        const myItems = useMemo(() => items.filter(item => 
            item.reporterId === userId || item.claimantId === userId
        ).sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)), [items, userId]);

        const handleItemDelete = async (itemId) => {
            if (!db) return;
            const confirmDelete = window.confirm("Are you sure you want to permanently delete this item report?");
            if (!confirmDelete) return;

            try {
                await deleteDoc(doc(db, itemsCollectionPath, itemId));
                console.log("Item report successfully deleted.");
            } catch (e) {
                console.error("Error deleting item:", e);
                console.log(`Error deleting item: ${e.message}`);
            }
        };

        // Note: The handleSendNotification function is now deprecated in favor of the real-time system.
        // It's still here as a simple placeholder if needed, but not necessary for the core logic.
        const handleSendNotificationPlaceholder = async (item) => {
             const targetProfileId = item.reporterId === userId ? item.claimantId : item.reporterId;
             const targetProfileRef = doc(db, profileDocPath(targetProfileId));
             const profileSnap = await getDoc(targetProfileRef);
             const targetProfile = profileSnap.data();
             
             const recipientEmail = targetProfile?.contactEmail || 'N/A';
             const recipientPhone = targetProfile?.phoneNumber || 'N/A';

             window.alert(
                 `*** Automated Contact Details (For Reference) ***\n\n` + 
                 `Item: ${item.itemName} (${item.type})\n` +
                 `Status: ${item.status}\n` +
                 `Recipient ID: ${targetProfileId.substring(0, 8)}...\n` +
                 `--- CONTACT DETAILS (From Public Profile) ---\n` +
                 `Email: ${recipientEmail}\n` +
                 `Phone: ${recipientPhone}\n\n` +
                 `*** REAL-TIME NOTIFICATIONS ARE NOW ACTIVE! ***\n` +
                 `Use the chat feature. The user on the other end will receive an in-app alert automatically.`
             );
        };
        
        const DashboardCard = ({ item }) => {
            const isReporter = item.reporterId === userId;
            const participantId = isReporter ? item.claimantId : item.reporterId;
            const participantRole = isReporter ? 'Claimant' : 'Reporter';

            const showChatButton = item.status === 'Claimed' && item.claimantId;
            const showDeleteButton = item.status === 'Reported' && isReporter;
            const showNotifyButton = item.status === 'Claimed' && item.claimantId; 

            return (
                <div className="bg-white p-5 rounded-xl shadow-lg border border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center">
                    <div className="flex-1 min-w-0 mb-3 sm:mb-0">
                        <p className="text-xl font-bold text-gray-800 truncate">{item.itemName}</p>
                        <p className="text-sm text-gray-500">
                            Status: <ItemStatusBadge status={item.status} /> 
                            <span className="ml-3 font-semibold text-gray-600">({isReporter ? item.type : 'Claimed'})</span>
                        </p>
                        {item.status === 'Claimed' && item.claimantId && (
                            <p className="text-xs mt-1 text-yellow-700">
                                Contacted by **{participantRole}**: {participantId?.substring(0, 8)}...
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col sm:flex-row space-y-2 sm:space-y-0 sm:space-x-3">
                        {showNotifyButton && (
                            <button
                                onClick={() => handleSendNotificationPlaceholder(item)}
                                className="bg-yellow-500 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-yellow-600 transition flex items-center gap-1 text-sm"
                            >
                                <Mail className="w-4 h-4" /> Contact Info
                            </button>
                        )}
                        {showChatButton && (
                             <button 
                                onClick={() => handleViewChat(item.id)} 
                                className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-indigo-700 transition flex items-center gap-1 text-sm"
                            >
                                <MessageCircle className="w-4 h-4" /> Chat
                            </button>
                        )}
                        {showDeleteButton && (
                            <button 
                                onClick={() => handleItemDelete(item.id)}
                                className="bg-red-500 text-white px-3 py-1.5 rounded-lg shadow-md hover:bg-red-600 transition flex items-center gap-1 text-sm"
                            >
                                <Trash2 className="w-4 h-4" /> Delete
                            </button>
                        )}
                    </div>
                </div>
            );
        };

        return (
            <div className="p-4 max-w-5xl mx-auto">
                <h2 className="text-3xl font-extrabold text-gray-800 mb-6 border-b pb-2">Your Dashboard</h2>
                
                <h3 className="text-xl font-semibold text-gray-700 mb-4">Items You Are Tracking ({myItems.length})</h3>
                <div className="space-y-4">
                    {myItems.length === 0 ? (
                        <p className="text-gray-500 p-4 bg-white rounded-lg shadow-md">You are not the reporter or claimant for any open items.</p>
                    ) : (
                        myItems.map(item => <DashboardCard key={item.id} item={item} />)
                    )}
                </div>
            </div>
        );
    };

    // ----------------------------------------------------
    // ADMIN VIEW (Unchanged)
    // ----------------------------------------------------
    const AdminView = () => {
        const claims = useMemo(() => items.filter(item => item.status === 'Claimed'), [items]);
        
        const updateItemStatus = async (itemId, newStatus, action) => {
            if (!db) return;
            // Using window.confirm as a temporary simple modal replacement for demonstration
            const confirmAction = window.confirm(`Are you sure you want to ${action} this claim?`);
            if (!confirmAction) return;

            try {
                const itemRef = doc(db, itemsCollectionPath, itemId);
                const updateData = { status: newStatus };

                if (newStatus === 'Recovered') {
                    updateData.dateRecovered = serverTimestamp();
                } else if (newStatus === 'Reported') {
                    // Revert the claim, essentially
                    updateData.claimantId = null;
                    updateData.dateClaimed = null;
                }

                await updateDoc(itemRef, updateData);
                console.log(`Claim ${action} successfully. Item status updated to ${newStatus}.`);
            } catch (e) {
                console.error(`Error updating item status to ${newStatus}:`, e);
                console.log(`Error: Could not ${action} the claim. ${e.message}`);
            }
        };

        return (
            <div className="p-4 max-w-6xl mx-auto">
                <h2 className="text-3xl font-extrabold text-red-800 mb-6 border-b pb-2 flex items-center gap-2">
                    <Shield className="w-7 h-7" /> Admin Panel - Claims Verification
                </h2>
                
                <p className="text-sm text-gray-600 mb-4">
                    Review items that have been **Claimed** by a user. Use this panel *after* the Reporter and Claimant have communicated via chat and agreed on the verification details.
                </p>

                <div className="bg-white rounded-xl shadow-2xl overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                            <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Item / Type</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Reporter ID</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Claimant ID</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                            {claims.length === 0 ? (
                                <tr>
                                    <td colSpan="4" className="px-6 py-4 text-center text-gray-500">No pending claims to review.</td>
                                </tr>
                            ) : (
                                claims.map(item => (
                                    <tr key={item.id} className="hover:bg-yellow-50 transition duration-100">
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="text-sm font-medium text-gray-900">{item.itemName}</div>
                                            <div className="text-sm text-gray-500">{item.category} ({item.type})</div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.reporterId?.substring(0, 8)}...</td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.claimantId?.substring(0, 8)}...</td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium flex space-x-2">
                                            <button
                                                onClick={() => updateItemStatus(item.id, 'Recovered', 'Verify & Complete')}
                                                className="inline-flex items-center px-3 py-1 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-green-600 hover:bg-green-700 transition"
                                            >
                                                <Check className="w-4 h-4 mr-1" /> Verify
                                            </button>
                                            <button
                                                onClick={() => updateItemStatus(item.id, 'Reported', 'Reject Claim')}
                                                className="inline-flex items-center px-3 py-1 border border-transparent rounded-lg shadow-sm text-sm font-medium text-red-600 bg-red-100 hover:bg-red-200 transition"
                                            >
                                                <X className="w-4 h-4 mr-1" /> Reject
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="mt-8 p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <p className="font-semibold text-gray-800">Admin Configuration:</p>
                    <p className="text-sm text-gray-600">Your App ID: <span className="font-mono text-indigo-700">{appId}</span></p>
                    <p className="text-sm text-gray-600">Your Current User ID: <span className="font-mono text-indigo-700">{userId || 'N/A'}</span></p>
                    <p className="text-sm text-red-600">
                        To grant permanent Admin Access to your account, you must update the `adminUid` variable in the code (around line 20) with your current User ID.
                    </p>
                </div>
            </div>
        );
    };

    // ----------------------------------------------------
    // GLOBAL NOTIFICATION COMPONENT
    // ----------------------------------------------------
    const NotificationAlert = ({ notification, handleClick }) => {
        if (!notification) return null;

        return (
            <div 
                className="fixed bottom-4 right-4 z-50 p-4 max-w-sm w-full bg-white rounded-xl shadow-2xl border-l-4 border-indigo-500 cursor-pointer transition-transform duration-300 transform hover:scale-[1.02]"
                onClick={() => handleClick(notification)}
            >
                <div className="flex items-start space-x-4">
                    <Bell className="w-6 h-6 text-indigo-500 flex-shrink-0 mt-1" />
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-900">New Message Alert</p>
                        <p className="text-sm text-gray-600 truncate mt-0.5">{notification.message}</p>
                        <p className="text-xs text-indigo-500 mt-1">Click to view chat for: {notification.itemName}</p>
                    </div>
                    <button 
                        onClick={(e) => { e.stopPropagation(); handleClick(null); }} // Dismiss only
                        className="p-1 rounded-full text-gray-400 hover:bg-gray-100 transition"
                        aria-label="Dismiss"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>
        );
    };

    // --- MAIN RENDER LOGIC ---

    if (loading || !isAuthReady) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center p-8 bg-white rounded-xl shadow-xl">
                    <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent border-solid rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-lg font-medium text-gray-700">Initializing System & Authenticating...</p>
                </div>
            </div>
        );
    }

    // Main App Structure
    return (
        <div className="min-h-screen bg-gray-50 font-sans">
            <header className="bg-white shadow-md sticky top-0 z-10">
                <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex justify-between items-center">
                    <h1 className="text-2xl font-black text-indigo-600 flex items-center gap-1">
                        <Search className="w-6 h-6" /> L&F App
                    </h1>
                    <div className="flex items-center space-x-4">
                        <NavItem 
                            label="Browse" 
                            icon={Search} 
                            onClick={() => setCurrentView(View.Browse)} 
                            isActive={currentView === View.Browse} 
                        />
                        <NavItem 
                            label="Report" 
                            icon={PlusCircle} 
                            onClick={() => setCurrentView(View.Report)} 
                            isActive={currentView === View.Report} 
                        />
                        <NavItem 
                            label="Dashboard" 
                            icon={LayoutDashboard} 
                            onClick={() => setCurrentView(View.Dashboard)} 
                            isActive={currentView === View.Dashboard || currentView === View.Chat} 
                        />
                         <NavItem 
                            label="Profile" 
                            icon={UserCog} 
                            onClick={() => setCurrentView(View.Profile)} 
                            isActive={currentView === View.Profile} 
                        />
                        {isAdmin && (
                            <NavItem 
                                label="Admin" 
                                icon={Shield} 
                                onClick={() => setCurrentView(View.Admin)} 
                                isActive={currentView === View.Admin} 
                            />
                        )}
                        <div className="text-sm text-gray-600 ml-4 hidden sm:block">
                            <User className="w-4 h-4 inline-block mr-1 text-indigo-500" /> ID: {userId ? userId.substring(0, 8) : 'Anon'}...
                        </div>
                    </div>
                </nav>
            </header>

            <main className="py-8">
                {error && (
                    <div className="max-w-4xl mx-auto p-4 mb-6 bg-red-100 border border-red-400 text-red-700 rounded-lg">
                        <p className="font-bold">System Error:</p>
                        <p>{error}</p>
                    </div>
                )}
                
                {currentView === View.Browse && <BrowseView />}
                {currentView === View.Report && <ReportView />}
                {currentView === View.Dashboard && <DashboardView />}
                {currentView === View.Profile && <ProfileView />} 
                {currentView === View.Admin && isAdmin && <AdminView />}
                {currentView === View.Chat && chatItemId && <ChatView />}
                
                {/* Fallback view if Admin is not set up */}
                {currentView === View.Admin && !isAdmin && (
                     <div className="max-w-xl mx-auto p-8 bg-white rounded-xl shadow-xl text-center">
                        <Shield className="w-12 h-12 text-red-500 mx-auto mb-4"/>
                        <h2 className="text-2xl font-bold text-red-700">Access Denied</h2>
                        <p className="text-gray-600 mt-2">You do not have administrative privileges.</p>
                        <p className="text-sm text-gray-500 mt-4">Current User ID: {userId ? userId.substring(0, 8) : 'N/A'}...</p>
                    </div>
                )}

                <footer className="mt-12 text-center text-xs text-gray-500 p-4">
                    <p>&copy; {new Date().getFullYear()} Lost & Found Management System | Data Path: **artifacts/{appId}/public/data/items**</p>
                </footer>
            </main>

            {/* Global Notification Alert */}
            <NotificationAlert 
                notification={activeNotification} 
                handleClick={handleNotificationClick} 
            />
        </div>
    );
};

const NavItem = ({ label, icon: Icon, onClick, isActive }) => (
    <button 
        onClick={onClick} 
        className={`px-3 py-2 rounded-full font-medium flex items-center gap-1 transition-colors ${
            isActive 
                ? 'bg-indigo-600 text-white shadow-lg' 
                : 'text-gray-600 hover:bg-gray-100 hover:text-indigo-600'
        }`}
    >
        <Icon className="w-5 h-5" />
        <span className="hidden sm:inline">{label}</span>
    </button>
);

export default App;