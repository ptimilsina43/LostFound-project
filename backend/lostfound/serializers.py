from rest_framework import serializers
from .models import Item

class ItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = Item
        fields = (
            'id', 'type', 'title', 'description', 
            'location', 'date', 'contact_email', 
            'reported_date', 'status', 'category'
        )
        read_only_fields = ('reported_date', 'status')
        
    def create(self, validated_data):
        # Set a default category if none is provided in the incoming data
        if 'category' not in validated_data or not validated_data['category']:
            validated_data['category'] = 'General'
        
        # Set a default status if none is provided (should be handled by model default, but for safety)
        if 'status' not in validated_data or not validated_data['status']:
            validated_data['status'] = 'reported'
            
        return Item.objects.create(**validated_data)
