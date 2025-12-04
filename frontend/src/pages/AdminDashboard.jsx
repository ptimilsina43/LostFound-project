import React, { useState, useEffect, useMemo } from "react";
import { collection, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';

// Helper function to get status colors
const getStatusStyle = (status) => {
    switch (status) {
        case 'Resolved': return 'bg-green-600 text-white';
        case 'Pending': return 'bg-yellow-500 text-black';
        case 'Matched': return 'bg-blue-600 text-white';
        default: return 'bg-gray-500 text-white';
    }
};

// Helper function for formatting dates
const formatDate = (timestamp) => {
    if (!timestamp) return 'N/A';
    // Timestamps from Firestore might be an object with .toDate() method, or a number (Date.now())
    const date = typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('en-US', { 
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
};

function AdminDashboard({ db, appId }) {
    const [allReports, setAllReports] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
    
    // Path to the public collection where all reports are stored
    const collectionPath = useMemo(() => `artifacts/${appId}/public/data/items`, [appId]);
    
    // Fetch all reported items
    useEffect(() => {
        if (!db) return;

        const itemsRef = collection(db, collectionPath);
        
        // Listen for real-time changes in the entire public collection
        const unsubscribe = onSnapshot(itemsRef, (snapshot) => {
            const fetchedItems = snapshot.docs
                .map(doc => ({ 
                    id: doc.id, 
                    ...doc.data() 
                }))
                // Sort by creation date (newest first)
                .sort((a, b) => b.createdAt - a.createdAt);
            
            setAllReports(fetchedItems);
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching all reports:", error);
            setStatusMessage({ type: 'error', text: 'Failed to load all reports.' });
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [db, collectionPath]);

    // Handle updating the status of an item (Approve, Match, etc.)
    const handleUpdateStatus = async (itemId, newStatus) => {
        if (!db) return;
        
        try {
            const itemDocRef = doc(db, collectionPath, itemId);
            const updateData = { status: newStatus };

            // Special case: if marking as Resolved/Matched, add the resolved timestamp
            if (newStatus === 'Resolved' || newStatus === 'Matched') {
                updateData.resolvedAt = Date.now();
            } else {
                // Ensure resolvedAt is cleared if status changes back
                updateData.resolvedAt = null;
            }

            await setDoc(itemDocRef, updateData, { merge: true });
            setStatusMessage({ type: 'success', text: `Item ${itemId} status updated to ${newStatus}!` });
        } catch (error) {
            console.error("Error updating item status:", error);
            setStatusMessage({ type: 'error', text: `Failed to update status for item ${itemId}.` });
        }
    };
    
    // Handle deleting a report
    const handleDelete = async (itemId) => {
        if (!db) return;
        
        // NOTE: Use a custom UI modal instead of window.confirm in real apps
        if (!window.confirm(`Are you sure you want to permanently delete report ${itemId}?`)) return;

        try {
            const itemDocRef = doc(db, collectionPath, itemId);
            await deleteDoc(itemDocRef);
            setStatusMessage({ type: 'success', text: `Report ${itemId} deleted successfully.` });
        } catch (error) {
            console.error("Error deleting item:", error);
            setStatusMessage({ type: 'error', text: 'Failed to delete report.' });
        }
    };

    if (isLoading) {
        return (
            <div className="max-w-7xl mx-auto min-h-[500px] p-8 flex items-center justify-center bg-gray-900 rounded-2xl shadow-xl">
                <div className="text-center">
                    <svg className="animate-spin h-8 w-8 text-indigo-400 mx-auto mb-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                    <p className="text-lg text-gray-400 mt-2">Loading all reports for admin review...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-6xl mx-auto mt-12 p-6 bg-gray-900 rounded-xl shadow-2xl text-gray-200 min-h-screen">
            <h1 className="text-4xl font-extrabold mb-8 text-center text-indigo-400 border-b border-gray-700 pb-4">
                Admin Panel - Manage All Reports
            </h1>
            
            <p className="text-gray-400 mb-6">
                Total Reports: <span className="font-bold text-indigo-300">{allReports.length}</span>
            </p>

            {statusMessage.text && (
                <div className={`p-3 mb-6 rounded-lg font-medium shadow-md ${statusMessage.type === 'success' ? 'bg-green-800 text-white' : 'bg-red-800 text-white'}`}>
                    {statusMessage.text}
                </div>
            )}

            <div className="overflow-x-auto rounded-lg shadow-xl">
                <table className="min-w-full divide-y divide-gray-700 bg-gray-800">
                    <thead>
                        <tr className="text-xs uppercase tracking-wider text-gray-400 bg-gray-700">
                            <th className="p-3 text-left">Type</th>
                            <th className="p-3 text-left">Title</th>
                            <th className="p-3 text-left">User ID (Reporter)</th>
                            <th className="p-3 text-left">Report Date</th>
                            <th className="p-3 text-left">Status</th>
                            <th className="p-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700">
                        {allReports.map((item) => (
                            <tr key={item.id} className="hover:bg-gray-700 transition duration-150">
                                <td className={`p-3 font-semibold ${item.itemType === 'Lost' ? 'text-red-300' : 'text-blue-300'}`}>{item.itemType}</td>
                                <td className="p-3 font-medium">{item.name}</td>
                                <td className="p-3 text-xs font-mono text-gray-400 max-w-[150px] truncate" title={item.reportedByUserId}>
                                    {item.reportedByUserId}
                                </td>
                                <td className="p-3 text-sm text-gray-400">{formatDate(item.createdAt)}</td>
                                <td className="p-3">
                                    <span className={`px-2 py-0.5 text-xs font-bold rounded-full ${getStatusStyle(item.status || 'Pending')}`}>
                                        {item.status || 'Pending'}
                                    </span>
                                </td>
                                <td className="p-3 flex gap-2">
                                    {item.status !== 'Matched' && item.status !== 'Resolved' && (
                                        <button 
                                            onClick={() => handleUpdateStatus(item.id, 'Matched')}
                                            className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-3 py-1 rounded-lg font-medium transition duration-150 shadow-md"
                                        >
                                            Mark Matched
                                        </button>
                                    )}
                                    {item.status === 'Matched' && (
                                        <button 
                                            onClick={() => handleUpdateStatus(item.id, 'Resolved')}
                                            className="bg-green-600 hover:bg-green-700 text-white text-xs px-3 py-1 rounded-lg font-medium transition duration-150 shadow-md"
                                        >
                                            Finalize Resolution
                                        </button>
                                    )}
                                    <button 
                                        onClick={() => handleDelete(item.id)}
                                        className="bg-red-600 hover:bg-red-700 text-white text-xs px-3 py-1 rounded-lg font-medium transition duration-150 shadow-md"
                                    >
                                        Delete
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {allReports.length === 0 && !isLoading && (
                <div className="p-8 text-center text-gray-400 bg-gray-800 rounded-lg mt-6 border border-dashed border-gray-700">
                    No reports found in the system.
                </div>
            )}
        </div>
    );
}

export default AdminDashboard;
