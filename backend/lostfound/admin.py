from django.contrib import admin
from .models import Item

# Register your models here.

@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    # list_display controls which fields are displayed on the list view
    # Fields must match the names in lostfound/models.py
    list_display = ('title', 'category', 'location', 'status', 'reported_date', 'contact_email')
    
    # list_filter adds filters to the right sidebar of the list view
    list_filter = ('status', 'category', 'location')
    
    # search_fields adds a search bar to filter by these fields
    search_fields = ('title', 'description', 'location')
    
    # Prevents accidental modification of the automatic date field
    readonly_fields = ('reported_date',)
