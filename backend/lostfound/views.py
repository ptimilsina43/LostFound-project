from rest_framework import viewsets
from .models import Item
from .serializers import ItemSerializer

class ItemViewSet(viewsets.ModelViewSet):
    """
    A viewset for viewing and editing Item instances.
    
    This viewset provides:
    1. List/Create: GET and POST to /api/items/
    2. Retrieve/Update/Delete: GET, PUT, PATCH, DELETE to /api/items/{id}/
    
    The React frontend uses PATCH to update the 'status' field when a user 
    clicks 'Mark as Resolved'. By using ModelViewSet, this is automatically 
    allowed, provided the 'status' field is in the serializer.
    """
    # Order by reported_date descending so the newest reports appear first
    queryset = Item.objects.all().order_by('-reported_date') 
    serializer_class = ItemSerializer
    
    # Explicitly list allowed methods (optional, but good practice to confirm PATCH)
    http_method_names = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']
