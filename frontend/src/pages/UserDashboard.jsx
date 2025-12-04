import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { collection, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';

const UserDashboard = ({ db, userId, appId, userName }) => {
    const [userItems, setUserItems] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });

    // Path to the public collection where all reports are stored
    const collectionPath = useMemo(() => `artifacts/${appId}/public/data/items`, [appId]);
    
    // Fetch user's reported items (filtered client-side for simplicity)
    useEffect(() => {
        if (!db || !userId) return;

        const itemsRef = collection(db, collectionPath);
        
        // Listen for real-time changes in the entire public collection
        const unsubscribe = onSnapshot(itemsRef, (snapshot) => {
            const fetchedItems = snapshot.docs
                .map(doc => ({ 
                    id: doc.id, 
                    ...doc.data(), 
                    // Convert timestamp to a readable date for display if available
                    createdAt: doc.data().createdAt, 
                    resolvedAt: doc.data().resolvedAt 
                }))
                // Filter client-side: only show items reported by the current user
                .filter(item => item.reportedByUserId === userId); 
            
            // Sort by creation date (newest first)
            setUserItems(fetchedItems.sort((a, b) => b.createdAt - a.createdAt));
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching user items:", error);
            setStatusMessage({ type: 'error', text: 'Failed to load your reports.' });
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [db, userId, collectionPath]);

    // Handle marking an item as resolved
    const handleResolve = async (itemId) => {
        if (!db) return;
        
        try {
            const itemDocRef = doc(db, collectionPath, itemId);
            await setDoc(itemDocRef, { 
                status: 'Resolved',
                resolvedAt: Date.now() // Add timestamp when resolved
            }, { merge: true });
            setStatusMessage({ type: 'success', text: 'Item marked as resolved!' });
        } catch (error) {
            console.error("Error resolving item:", error);
            setStatusMessage({ type: 'error', text: 'Failed to resolve item.' });
        }
    };
    
    // Handle deleting a report
    const handleDelete = async (itemId) => {
        if (!db) return;
        
        // NOTE: In a production app, this should be replaced with a custom UI modal
        if (!window.confirm('Are you sure you want to permanently delete this report? This action cannot be undone.')) return;

        try {
            const itemDocRef = doc(db, collectionPath, itemId);
            await deleteDoc(itemDocRef);
            setStatusMessage({ type: 'success', text: 'Item report deleted successfully.' });
        } catch (error) {
            console.error("Error deleting item:", error);
            setStatusMessage({ type: 'error', text: 'Failed to delete report.' });
        }
    };

    const getStatusStyle = (status) => {
        switch (status) {
            case 'Resolved': return 'bg-green-200 text-green-900 border-green-400';
            case 'Lost': return 'bg-red-200 text-red-900 border-red-400';
            case 'Found': return 'bg-blue-200 text-blue-900 border-blue-400';
            case 'Open': default: return 'bg-yellow-200 text-yellow-900 border-yellow-400';
        }
    };
    
    // Helper function for formatting dates
    const formatDate = (timestamp) => {
        if (!timestamp) return 'N/A';
        return new Date(timestamp).toLocaleDateString('en-US', { 
            year: 'numeric', month: 'short', day: 'numeric' 
        });
    };

    if (isLoading) {
        return (
            <div className="max-w-7xl mx-auto min-h-[500px] p-8 flex items-center justify-center bg-white rounded-2xl shadow-xl">
                <div className="text-center">
                    <svg className="animate-spin h-8 w-8 text-indigo-500 mx-auto mb-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                    <p className="text-lg text-gray-600 mt-2">Loading your personal reports...</p>
                </div>
            </div>
        );
    }
    
    return (
        <div className="max-w-7xl mx-auto p-4 md:p-12 bg-white rounded-2xl shadow-xl border border-gray-200">
            <h2 className="text-4xl font-extrabold text-indigo-700 mb-4">
                Welcome, {userName}!
            </h2>
            <p className="text-gray-500 mb-8 pb-3 border-b">
                Your unique User ID is: <code className="font-mono bg-gray-100 p-1 rounded break-words text-sm text-gray-700">{userId}</code>
            </p>

            <h3 className="text-2xl font-semibold text-gray-800 mb-6">Your Reported Items ({userItems.length})</h3>
            
            {statusMessage.text && (
                <div className={`p-3 mb-4 rounded-lg font-medium shadow-sm ${statusMessage.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {statusMessage.text}
                </div>
            )}

            {userItems.length === 0 ? (
                <div className="p-12 text-center bg-gray-50 rounded-lg border border-dashed border-gray-300">
                    <p className="text-gray-500 text-lg">You haven't reported any items yet.</p>
                    <Link to="/lostfound" className="mt-4 inline-block text-indigo-600 font-medium hover:text-indigo-800 transition duration-150">
                        File a new report now.
                    </Link>
                </div>
            ) : (
                <div className="space-y-6">
                    {userItems.map(item => (
                        <div key={item.id} className="bg-white p-6 rounded-xl shadow-lg border-l-4 border-indigo-500 hover:shadow-xl transition duration-300">
                            <div className="flex justify-between items-start mb-3">
                                <h4 className="text-xl font-bold text-gray-800">{item.name}</h4>
                                <span className={`px-3 py-1 text-xs font-bold rounded-full border ${getStatusStyle(item.status || 'Open')}`}>
                                    {item.status || 'Open'}
                                </span>
                            </div>
                            
                            <div className="text-sm text-gray-600 space-y-1 mb-4">
                                <p>
                                    <span className={`px-2 py-0.5 text-xs font-medium rounded ${item.itemType === 'Lost' ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-700'}`}>{item.itemType}</span>
                                    &middot; Reported: {formatDate(item.createdAt)} 
                                    {item.status === 'Resolved' && (
                                        <span className="ml-3 text-green-700 font-semibold">
                                            &middot; Resolved: {formatDate(item.resolvedAt)}
                                        </span>
                                    )}
                                </p>
                                <p className="mt-2">{item.description}</p>
                            </div>
                            
                            <div className="flex space-x-3 mt-4 pt-4 border-t border-gray-100">
                                {item.status !== 'Resolved' && (
                                    <button
                                        onClick={() => handleResolve(item.id)}
                                        className="flex items-center space-x-1 px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg shadow-md hover:bg-green-700 transition duration-150"
                                    >
                                        Mark as Found/Resolved
                                    </button>
                                )}
                                <button
                                    onClick={() => handleDelete(item.id)}
                                    className="flex items-center space-x-1 px-4 py-2 bg-gray-300 text-gray-800 text-sm font-medium rounded-lg shadow-md hover:bg-gray-400 transition duration-150"
                                >
                                    Delete Report
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default UserDashboard;
