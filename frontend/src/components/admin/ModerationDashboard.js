// ==============================================================
// ADMIN MODERATION DASHBOARD
// This component displays flagged content for admin review
// ==============================================================

import React, { useState, useEffect } from 'react';
import {
  Box,
  Heading,
  Text,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Badge,
  Button,
  HStack,
  VStack,
  useToast,
  Container,
  SimpleGrid,
  Stat,
  StatLabel,
  StatNumber,
  Icon,
  Flex,
  Spinner,
  Divider,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiCheckCircle, FiTrash2, FiEye } from 'react-icons/fi';
import axios from 'axios';
import { API_BASE_URL } from '../../config/api';
import AdminNavbar from './AdminNavbar';

const ModerationDashboard = () => {
  const [flaggedContent, setFlaggedContent] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  // Fetch flagged content and stats on component mount
  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch flagged content
      const flaggedResponse = await axios.get(
        `${API_BASE_URL}/api/admin/moderation/flagged`,
        {
          headers: { Authorization: localStorage.getItem('token') },
        }
      );

      // Fetch statistics
      const statsResponse = await axios.get(
        `${API_BASE_URL}/api/admin/moderation/stats`,
        {
          headers: { Authorization: localStorage.getItem('token') },
        }
      );

      setFlaggedContent(flaggedResponse.data.items);
      setStats(statsResponse.data);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching moderation data:', error);
      toast({
        title: 'Error',
        description: 'Failed to load moderation data',
        status: 'error',
        duration: 3000,
        isClosable: true,
      });
      setLoading(false);
    }
  };

  // Approve flagged content
  const handleApprove = async (contentId, contentType) => {
    try {
      await axios.post(
        `${API_BASE_URL}/api/admin/moderation/approve`,
        { contentId, contentType },
        {
          headers: { Authorization: localStorage.getItem('token') },
        }
      );

      toast({
        title: '✅ Content Approved',
        description: 'Content has been approved and is now visible',
        status: 'success',
        duration: 3000,
        isClosable: true,
      });

      // Refresh data
      fetchData();
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to approve content',
        status: 'error',
        duration: 3000,
        isClosable: true,
      });
    }
  };

  // Delete content
  const handleDelete = async (contentId, contentType) => {
    try {
      await axios.delete(
        `${API_BASE_URL}/api/delete-${contentType}/${contentId}`,
        {
          headers: { Authorization: localStorage.getItem('token') },
        }
      );

      toast({
        title: '🗑️ Content Deleted',
        description: 'Content has been permanently removed',
        status: 'info',
        duration: 3000,
        isClosable: true,
      });

      // Refresh data
      fetchData();
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to delete content',
        status: 'error',
        duration: 3000,
        isClosable: true,
      });
    }
  };

  // Get badge color based on sentiment
  const getSentimentColor = (sentiment) => {
    switch (sentiment) {
      case 'positive':
        return 'green';
      case 'negative':
        return 'red';
      case 'mixed':
        return 'purple';
      default:
        return 'gray';
    }
  };

  return (
    <Box minH="100vh" bg="gray.50">
      <AdminNavbar />

      <Container maxW="7xl" py={8}>
        {/* Header */}
        <Flex justify="space-between" align="center" mb={8}>
          <VStack align="start" spacing={1}>
            <Heading fontSize="3xl" color="gray.800">
              🛡️ Content Moderation Dashboard
            </Heading>
            <Text color="gray.600">Review and manage AI-flagged content</Text>
          </VStack>
          <Button
            colorScheme="blue"
            onClick={fetchData}
            leftIcon={<Icon as={FiCheckCircle} />}
          >
            Refresh
          </Button>
        </Flex>

        {/* Statistics Cards */}
        {stats && (
          <SimpleGrid columns={{ base: 1, md: 4 }} spacing={6} mb={8}>
            <Box bg="white" p={6} borderRadius="xl" shadow="md">
              <Stat>
                <StatLabel color="gray.600" fontSize="sm">
                  Total Flagged
                </StatLabel>
                <StatNumber fontSize="3xl" color="orange.500">
                  {stats.totalFlagged}
                </StatNumber>
              </Stat>
            </Box>

            <Box bg="white" p={6} borderRadius="xl" shadow="md">
              <Stat>
                <StatLabel color="gray.600" fontSize="sm">
                  Pending Review
                </StatLabel>
                <StatNumber fontSize="3xl" color="yellow.500">
                  {stats.pending}
                </StatNumber>
              </Stat>
            </Box>

            <Box bg="white" p={6} borderRadius="xl" shadow="md">
              <Stat>
                <StatLabel color="gray.600" fontSize="sm">
                  Auto-Hidden
                </StatLabel>
                <StatNumber fontSize="3xl" color="red.500">
                  {stats.autoHidden}
                </StatNumber>
              </Stat>
            </Box>

            <Box bg="white" p={6} borderRadius="xl" shadow="md">
              <Stat>
                <StatLabel color="gray.600" fontSize="sm">
                  Avg Sentiment
                </StatLabel>
                <StatNumber fontSize="3xl" color="blue.500">
                  {stats.avgSentiment}
                </StatNumber>
              </Stat>
            </Box>
          </SimpleGrid>
        )}

        <Divider mb={6} />

        {/* Flagged Content Table */}
        <Box bg="white" borderRadius="xl" shadow="md" overflow="hidden">
          <Box p={6} bg="gray.50" borderBottom="1px" borderColor="gray.200">
            <Heading fontSize="xl" color="gray.800">
              ⚠️ Flagged Content ({flaggedContent.length})
            </Heading>
          </Box>

          {loading ? (
            <Flex justify="center" align="center" minH="300px">
              <VStack spacing={4}>
                <Spinner size="xl" color="blue.500" thickness="4px" />
                <Text color="gray.500">Loading flagged content...</Text>
              </VStack>
            </Flex>
          ) : flaggedContent.length === 0 ? (
            <Flex justify="center" align="center" minH="300px">
              <VStack spacing={3}>
                <Icon as={FiCheckCircle} boxSize={16} color="green.400" />
                <Heading fontSize="lg" color="gray.600">
                  All Clear! 🎉
                </Heading>
                <Text color="gray.500">No flagged content to review</Text>
              </VStack>
            </Flex>
          ) : (
            <Box overflowX="auto">
              <Table variant="simple">
                <Thead bg="gray.100">
                  <Tr>
                    <Th>Type</Th>
                    <Th>User</Th>
                    <Th>Content Preview</Th>
                    <Th>Sentiment</Th>
                    <Th>Categories</Th>
                    <Th>Date</Th>
                    <Th>Actions</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {flaggedContent.map((item, index) => (
                    <Tr key={index} _hover={{ bg: 'gray.50' }}>
                      <Td>
                        <Badge
                          colorScheme={item.content_type === 'post' ? 'blue' : 'purple'}
                        >
                          {item.content_type}
                        </Badge>
                      </Td>

                      <Td>
                        <Text fontWeight="600" color="gray.700">
                          {item.username}
                        </Text>
                      </Td>

                      <Td maxW="300px">
                        <Text noOfLines={2} fontSize="sm" color="gray.600">
                          {item.content_preview}
                        </Text>
                      </Td>

                      <Td>
                        <Badge
                          colorScheme={getSentimentColor(item.sentiment)}
                          fontSize="xs"
                        >
                          {item.sentiment}
                        </Badge>
                      </Td>

                      <Td>
                        <VStack align="start" spacing={1}>
                          {item.flagged_categories &&
                            JSON.parse(item.flagged_categories).map((cat, i) => (
                              <Badge key={i} colorScheme="red" fontSize="xs">
                                {cat}
                              </Badge>
                            ))}
                        </VStack>
                      </Td>

                      <Td>
                        <Text fontSize="xs" color="gray.500">
                          {new Date(item.created_at).toLocaleDateString()}
                        </Text>
                      </Td>

                      <Td>
                        <HStack spacing={2}>
                          <Button
                            size="sm"
                            colorScheme="green"
                            leftIcon={<FiCheckCircle />}
                            onClick={() =>
                              handleApprove(item.content_id, item.content_type)
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            colorScheme="red"
                            leftIcon={<FiTrash2 />}
                            onClick={() =>
                              handleDelete(item.content_id, item.content_type)
                            }
                          >
                            Delete
                          </Button>
                        </HStack>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>
          )}
        </Box>
      </Container>
    </Box>
  );
};

export default ModerationDashboard;
